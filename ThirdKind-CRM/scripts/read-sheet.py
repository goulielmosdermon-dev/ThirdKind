"""
Turns the "ThirdKind Agency" spreadsheet, downloaded as .xlsx, into the file
import-sheet.ts reads. Needs openpyxl.

    python read-sheet.py sheet.xlsx private/source/sheet-people.json

Every filled cell and cell comment of a row is kept under "fields".
"""
import datetime, json, re, sys
import openpyxl

SKIP = {'Expenses': 'not about people', 'Schedule': 'a to-do list', 'PR': 'empty'}
EMAIL = re.compile(r"[\w.+'-]+@[\w-]+(?:\.[\w-]+)+")
BLANK = {'', 'n/a', 'to fill', 'not verified', 'not publicly found', '#error!', 'hmm?', 'contact via website', 'not publicly confirmed'}

def text(value):
    if value is None: return ''
    if isinstance(value, datetime.datetime): return value.date().isoformat()
    if isinstance(value, float) and value.is_integer(): value = int(value)
    return str(value).replace('\u202f', ' ').replace('\u200b', '').strip()

def good(value): return '' if value.strip().lower() in BLANK else value.strip()

def split_name(value):
    """"Ann Lee (CEO); Bo Ray (CMO)" is two names and two roles."""
    value = re.sub(r'^\s*letter to\s*-?\s*', '', good(value), flags=re.I)
    if value.startswith('⚠'): return '', ''
    roles = re.findall(r'\(([^()]*)\)', value)
    name = re.sub(r'\([^()]*\)', '', value)
    name = re.sub(r'\s*[;\n]\s*', ', ', name)
    name = re.sub(r'\s+', ' ', name).strip(' ,;-.')
    # "George Schmidt CEO UK/EUROPE" and "Ann Lee, Chief Brand Officer"
    title = re.match(r'(\S+ (?:de |van |von )?\S+?),? ((?:CEO|CMO|VP|Chief|Marketing Manager|Head of)\b.*)$', name)
    if title: name, roles = title.group(1), roles + [title.group(2)]
    return name, '; '.join(roles)

# tab -> list name, and which heading fills which field
LETTERS = dict(name='Contact', company='Company', email='Email', next='Next Action', industry='Industry', country='Country', phone='Phone', address='Address', website='Website', history='History')
TABS = {
    'Letters': ('Letters', LETTERS),
    'Batch 4': ('Batch 4', LETTERS),
    'Batch 5': ('Batch 5', {**LETTERS, 'address': 'Recipient office / mailing route'}),
    'Batch 6': ('Batch 6', LETTERS),
    "Letters - VC's": ('VCs', LETTERS), 'Letters - VCs': ('VCs', LETTERS),
    'Finance Letters': ('Finance Letters', dict(name='Name', company='Company', phone='Phone', email='Email', address='Address')),
    'Nurture': ('', dict(name='Primary contact', company='Company', role='Role in correspondence', email='Primary email')),
    'Letters Backup': ('', dict(name='Name', company='Company', email='Email', address='Address', phone='Phone', website='Webiste', history='Notes')),
    'KP contacts': ('KP contacts', dict(name='Name', role='Role', company='Company', country='Country', website='Company Website')),
    'Consulting': ('Consulting', dict(name='Recommended person', company='Agency name', role='Role / remit', email='Email or contact route', address='HQ / Athens office address', website='Website')),
    'Management Consulting': ('Management Consulting', dict(name='Recommended person / team', company='Company', role='Role / remit', email='Email or contact route', address='Athens office / HQ address', website='Website')),
    'Creative Directors': ('Creative Directors', dict(name='Name', company='Company', role='Position', website='Website', history='Notes')),
    'Warm Contacts': ('Warm Contacts', dict(name='Name', history='About', next='Ask')),
    'Fashion': ('Fashion', dict(name='CEO Name', company='Company Name', email='CEO email', phone='Phone', address='Address', website='Company Website', history='Notes')),
    'Sales Agencies Auto': ('Sales Agencies', dict(name='Decision Maker Name', company='Company', email='Email', phone='Phone', address='Physical HQ Address', history='Notes')),
    'Shipowners': ('Shipowners', dict(name='Name', company='Company', phone='Company Phone Number', email='Email', address='Primary Address', history='Notes')),
    'Film Leads': ('Film Leads', dict(name='Name', company='Company', role='Verified role', email='Published email / route', phone='Published phone', website='Contact URL', history='Existing discussion notes')),
    'Film Leads?': ('Film Leads', dict(name='Name', company='Company', role='Verified role', email='Published email / route', phone='Published phone', website='Contact URL', history='Existing discussion notes')),
}
HEADER_ROW = {'Sales Agencies Auto': 2}

def person(tab, row, into, **known):
    known = {key: good(value) for key, value in known.items()}
    emails = EMAIL.findall(known.pop('email', ''))
    name, role = split_name(known.pop('name', ''))
    return {'tab': tab, 'row': row, 'list': into, 'name': name, 'role': known.pop('role', '') or role, 'emails': [one.lower().strip('.') for one in emails], **known}

def status(get):
    letter, sent = get('Letter') or get('Letter Status') or get('Status'), get('Sent') or get('Sent Status')
    follow, outcome = get('Follow-up') or get('Follow Up Email'), get('Outcome') or get('N/A')
    stage = ('posted' if sent == 'Sent' else 'rewrite' if letter in ('For Re-Write',) else 'written' if letter in ('Written', 'Re-Written', 'To Send') else 'not_written' if letter == 'Not Written' else '')
    return {'stage': stage, 'followup': follow, 'outcome': outcome}

def table(sheet, tab, into, columns):
    start = HEADER_ROW.get(tab, 1)
    heads = [text(cell.value) for cell in sheet[start]]
    # Two headings were left as a placeholder value in the sheet.
    def col(name): return heads.index(name) if name in heads else None
    for cells in sheet.iter_rows(min_row=start + 1):
        values = [text(cell.value) for cell in cells]
        if not any(good(v) for v in values) or 'Name' in values and 'Company' in values: continue
        get = lambda name: values[col(name)] if col(name) is not None else ''
        known = {key: get(head) for key, head in columns.items()}
        if not (good(known.get('company', '')) or good(known.get('name', ''))): print('no name or company', tab, cells[0].row); continue
        fields = []
        for head, cell, value in zip(heads, cells, values):
            if value and value not in ('N/A', '#ERROR!'):
                fields.append([('' if head.startswith('Στήλη') else head) or 'Note', value])
            link = cell.hyperlink.target if cell.hyperlink else None
            if link and link not in value and not link.startswith('mailto:'): fields.append([f'{head} link', link])
            if cell.comment: fields.append([f'{head} comment', text(cell.comment.text)])
        one = person(tab, cells[0].row, into, **known)
        if tab == 'Fashion' and not one['emails'] and EMAIL.search(get('CMO email')):
            one['name'], one['role'] = split_name(get('CMO Name'))[0], 'CMO'
            one['emails'] = [EMAIL.findall(get('CMO email'))[0].lower()]
        elif tab == 'Fashion': one['role'] = one['role'] or ('CEO' if one['name'] else '')
        one['fields'] = fields
        if into in ('Letters', 'Batch 4', 'Batch 5', 'Batch 6', 'VCs', 'Finance Letters') or tab == 'Letters Backup': one.update(status(get))
        if tab == 'Batch 6' and get('Letter') == 'To Send': one['stage'] = 'written'
        if tab in ('Creative Directors', 'Fashion'): one['stage'] = 'posted' if (get('Status') or get('Sent')) == 'Sent' else ''
        if tab == 'Shipowners':
            # The notes there are what to do next.
            one['followup'] = get('Στήλη 1')
            one['next'] = '. '.join(v for v in (good(get('Στήλη 1')), good(get('Notes'))) if v)
        if tab == 'Letters': one['batch'] = get('Batch')
        if tab == 'Nurture':
            one['said'], one['context'] = get('What they said'), get('Conversation / context')
            one['relationship'], one['cadence'] = get('Relationship'), get('Suggested cadence')
            one['reviewed'], one['replied_on'] = get('Reviewed on'), get('Last human reply')
        if tab == 'Warm Contacts' and (cells[0].row >= 18 or one['name'].isupper() and len(fields) == 1): continue
        yield one

def blocks(sheet, tab, into):
    """Free-form tabs: a name, and under it their role, company and address."""
    grid = {(cell.row, cell.column): text(cell.value) for row in sheet.iter_rows() for cell in row if text(cell.value)}
    if tab == 'Chris and G Campaign':
        for (row, column), value in sorted(grid.items()):
            if EMAIL.fullmatch(value):
                name, role, company = (grid.get((row - up, column), '') for up in (3, 2, 1))
                note = [v for (r, c), v in grid.items() if row - 4 <= r < row and c != column and v.isupper()]
                yield {**person(tab, row - 3, into, name=name, role=role, company=company, email=value), 'fields': [['Name', name], ['Role', role], ['Company', company], ['Email', value]] + [['Note', v] for v in note]}
        return
    heading = {}
    for (row, column), value in sorted(grid.items()):
        if row >= 72:
            if column != 5: continue
            v = lambda c: grid.get((row, c), '')
            yield {**person(tab, row, into, name=f'{v(5)} {v(6)}', role=v(7), company=v(9), email=v(10), address=v(16), country='USA'), 'fields': [[h, v(c)] for h, c in (('Name', 5), ('Surname', 6), ('Role', 7), ('LinkedIn', 8), ('Company', 9), ('Email', 10), ('Seniority', 11), ('Departments', 12), ('Functions', 13), ('City', 14), ('State', 15), ('Address', 16)) if v(c)] + [['Group', 'FORD MARKETING CONTACTS']]}
            continue
        if 'COMMENTED ON' in value: heading[column] = value
        if not value.startswith('http'): continue
        above, up = [], row - 1
        while up > row - 4 and len(above) < 2:
            found = grid.get((up, column), '')
            if found.startswith('http') or found.isupper(): break
            if found: above.insert(0, found)
            up -= 1
        if not above: continue
        name, _, role = above[0].partition(' - ')
        aside = re.match(r'(\S+ \S.*?) \((.{6,})\)$', above[0])
        if not role and aside: name, role = aside.groups()
        title = re.match(r'(\S+ \S+) (President .+)$', above[0])
        if title: name, role = title.groups()
        if len(above) > 1: role = above[1]
        extra = [['Connection', f"{heading[column].title()}: found through their activity"]] if column in heading else []
        yield {**person(tab, row, into, name=name, role=role, company='Ford' if 'ford' in role.lower() else ''), 'fields': [['Name', above[0]]] + ([['Role', above[1]]] if len(above) > 1 else []) + [['LinkedIn', value]] + extra}
    boss = grid.get((11, 2), '')
    yield {**person(tab, 11, into, name=grid[(11, 1)], company='Ford'), 'fields': [['Name', grid[(11, 1)]], ['Note', boss], ['Goal', grid.get((3, 11), '')]]}

out = []
for sheet in openpyxl.load_workbook(sys.argv[1], data_only=True):
    tab = sheet.title
    if tab in SKIP: print('skipped', tab, '-', SKIP[tab]); continue
    if tab in TABS: found = list(table(sheet, tab, *TABS[tab]))
    if tab == 'Warm Contacts':
        # One loose card at the foot of the tab: two people from one company.
        v = lambda row, column: text(sheet.cell(row, column).value)
        second = v(18, 2).split(' / ')
        for name, role, email, extra in ((v(18, 1), v(19, 1), v(21, 1), v(18, 3)), (second[0], second[-1], v(20, 2), v(22, 2))):
            found.append({**person(tab, 18, tab, name=name, role=role, company=v(20, 1), email=email), 'fields': [['Name', name], ['Role', role], ['Company', v(20, 1)], ['Email', email], ['Note', extra]]})
    if tab in TABS: pass
    elif tab in ('Ford Contact Tree', 'Chris and G Campaign'): found = list(blocks(sheet, tab, 'Ford' if 'Ford' in tab else tab))
    else: print('UNKNOWN TAB', tab); continue
    print(f'{tab}: {len(found)}'); out += found
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
