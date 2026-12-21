---
name: thirdkind-crm
description: Use for anything about the ThirdKind CRM. Running a prepared task, refreshing conversations, checking for updates, drafting letters follow-ups or kind emails, scheduling approved drafts in Gmail, or the weekly review.
---

# ThirdKind CRM

1. Call `get_rules` first, every time. The rules live in the CRM and may have changed. They take priority over this file.
2. Find the work. If the user gave a task id, call `get_task`. Otherwise call `list_tasks` and ask which one.
3. Tell the user who is included and what will happen, then wait for a yes.
4. Work through the people one at a time and save each result in the CRM as you go, so stopping halfway loses nothing.
5. Finish with `update_task` and a short account of what was done, what was skipped and why.

Writing to a person is never your decision. Drafts go into the CRM with `propose_kind_draft` or `prepare_letter_drafts`. Only drafts the user approved on the website can be claimed for scheduling, and only Gmail's own Schedule send is used.

If a tool refuses, report the reason. Do not look for another way round.
