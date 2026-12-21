'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { blanksIn, isTemplate } from '../core/letters';

import { CallError, call } from './client';
import s from './crm.module.css';

import type { Letter, List } from '../core/types';

/** What is around the letter needs to know about what is being typed. */
export type Typing = { flush: () => Promise<void>; dirty: () => boolean };

/** One letter on its pages: typing, images, printing. It saves itself. */
export function LetterEditor({
  letter,
  name,
  batches,
  typingRef,
  onSaved,
  status,
  onStatus,
  onApprove,
  onCopy,
  onDelete,
  onClose,
}: {
  letter: Letter;
  name: string;
  batches: Pick<List, 'id' | 'name'>[];
  typingRef: React.RefObject<Typing | null>;
  /** Only a template is approved. */
  onApprove?: (list: string) => Promise<void>;
  onSaved: (letter: Letter) => void;
  status: string;
  onStatus: (status: string) => void;
  onCopy?: (body: string) => void;
  /** Called once the deletion is saved, with the version to undo from. */
  onDelete: (version: number) => void;
  /** In a window over the table, rather than on its own page. */
  onClose?: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const version = useRef(letter.version);
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saving = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [title, setTitle] = useState(letter.title);
  const [batch, setBatch] = useState(letter.list_id ?? '');
  const [approving, setApproving] = useState(false);
  const template = isTemplate(letter);
  // Set once, so a save never moves the cursor. The server has already reduced
  // the stored text to paragraphs, line breaks and emphasis.
  const [opened] = useState({ __html: letter.body || '<p><br></p>' });
  const [words, setWords] = useState(0);
  const [blanks, setBlanks] = useState<string[]>([]);
  const [pages, setPages] = useState(1);
  const [conflict, setConflict] = useState(false);
  const [chosen, setChosen] = useState<Frame | null>(null);
  /** Something on this page is being dragged to another place on it. */
  const moving = useRef(false);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const patch = pending.current;
      if (!Object.keys(patch).length) return;
      pending.current = {};
      saving.current = true;
      onStatus('Saving');
      try {
        const saved = await call<Letter>('saveLetter', {
          id: letter.id,
          base: version.current,
          patch,
        });
        version.current = saved.version;
        onSaved(saved);
        onStatus('Saved');
      } catch (error) {
        // Keep the words: they are tried again with the next edit.
        pending.current = { ...patch, ...pending.current };
        if (error instanceof CallError && error.status === 409)
          setConflict(true);
        onStatus(error instanceof Error ? error.message : 'Not saved');
      } finally {
        saving.current = false;
      }
    });
    return queue.current;
  }, [letter.id, onSaved, onStatus]);

  const edit = useCallback(
    (patch: Record<string, unknown>) => {
      Object.assign(pending.current, patch);
      onStatus('Saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush, onStatus],
  );

  const measure = () => {
    if (sheet.current) setPages(pagesIn(sheet.current));
    setWords(
      sheet.current?.innerText.trim().split(/\s+/).filter(Boolean).length ?? 0,
    );
    setBlanks(template ? [] : blanksIn(sheet.current?.innerText ?? ''));
  };

  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    measure();
    // Lines are longer or shorter once the letter's own face has arrived.
    void document.fonts.ready.then(measure);
    const mine = {
      flush,
      dirty: () => Object.keys(pending.current).length > 0 || saving.current,
    };
    typingRef.current = mine;
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      if (typingRef.current === mine) typingRef.current = null;
      leave();
    };
    // Only when a letter is opened: later saves must not move the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typed = () => {
    setChosen(null);
    measure();
    edit({ body: sheet.current?.innerHTML ?? '' });
  };

  /** Where typing would go now, or the end of the letter. */
  const caret = (): Range => {
    const selection = window.getSelection();
    const page = sheet.current!;
    if (selection?.rangeCount && page.contains(selection.anchorNode))
      return selection.getRangeAt(0).cloneRange();
    const end = document.createRange();
    end.selectNodeContents(page);
    end.collapse(false);
    return end;
  };
  const place = (range: Range) => {
    sheet.current?.focus({ preventScroll: true });
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  async function addImages(files: File[], at: Range) {
    for (const file of files) {
      onStatus('Adding image');
      try {
        const name = await storeImage(file);
        if (!sheet.current) return;
        place(at);
        // Through the browser, so its own undo knows about it.
        document.execCommand(
          'insertHTML',
          false,
          `<p><img src="/CRM/api/letter-image?name=${name}" width="100%"></p>`,
        );
        at = caret();
        at.collapse(false);
      } catch (error) {
        onStatus(error instanceof Error ? error.message : 'Image not added');
        return;
      }
    }
  }
  const choose = (image: HTMLImageElement) => {
    const range = document.createRange();
    range.selectNode(image);
    place(range); // So Backspace, cut and copy act on it.
    setChosen(frameOf(image));
  };
  const resize = (down: React.PointerEvent) => {
    const image = chosen?.image;
    const column = image?.closest('p, div');
    if (!image || !column) return;
    down.preventDefault();
    const handle = down.currentTarget;
    handle.setPointerCapture(down.pointerId);
    const whole = column.getBoundingClientRect().width;
    const move = (event: Event) => {
      const wide =
        (event as PointerEvent).clientX - image.getBoundingClientRect().left;
      const size = Math.round((100 * wide) / whole);
      image.setAttribute('width', `${Math.min(100, Math.max(5, size))}%`);
      setChosen(frameOf(image));
    };
    handle.addEventListener('pointermove', move);
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      typed();
      setChosen(frameOf(image));
    };
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  return (
    <>
      <style>{'@page { size: A4; margin: 50mm 55mm; }'}</style>
      <div className={`${s.toolbox} ${s.noprint}`}>
        <div className={s.letterHead}>
          {template ? (
            <input
              className={s.letterTitle}
              aria-label="Title"
              placeholder="Title"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                edit({ title: event.target.value });
              }}
            />
          ) : (
            <h1 className={s.letterTitle}>{name}</h1>
          )}
          <div className={s.letterTools}>
            {template ? (
              <>
                <select
                  aria-label="Batch"
                  value={batch}
                  onChange={(event) => {
                    setBatch(event.target.value);
                    edit({ list_id: event.target.value || null });
                  }}
                >
                  <option value="">Choose a batch</option>
                  {batches.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={s.button}
                  disabled={!batch || approving}
                  title="Writes this letter out for everyone in the batch"
                  onClick={() => {
                    setApproving(true);
                    void onApprove?.(batch).finally(() => setApproving(false));
                  }}
                >
                  {approving ? 'Writing' : 'Approve'}
                </button>
              </>
            ) : null}
            {template
              ? ['First name', 'Company'].map((field) => (
                  <button
                    key={field}
                    type="button"
                    title={`Adds each person's ${field.toLowerCase()} here`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      sheet.current?.focus();
                      document.execCommand('insertText', false, `{${field}}`);
                    }}
                  >
                    {`{${field}}`}
                  </button>
                ))
              : null}
            {onCopy ? (
              <button
                type="button"
                onClick={() => onCopy(sheet.current?.innerHTML ?? '')}
              >
                Duplicate
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void flush().then(() => window.print())}
            >
              Print or PDF
            </button>
            <button
              type="button"
              onClick={() => {
                edit({ archived: true });
                void flush().then(() => {
                  if (!('archived' in pending.current)) {
                    onDelete(version.current);
                    return;
                  }
                  // Not saved: a later edit must not delete it by surprise.
                  delete pending.current.archived;
                });
              }}
            >
              Delete
            </button>
          </div>
          {onClose ? (
            <button
              type="button"
              className={`${s.button} ${s.letterClose}`}
              onClick={onClose}
            >
              Close
            </button>
          ) : null}
        </div>
        {blanks.length ? (
          <div className={`${s.letterAlert} ${s.alert}`} role="alert">
            Fill in {blanks.join(' and ')} before printing.
          </div>
        ) : null}
        {conflict ? (
          <div className={`${s.letterAlert} ${s.alert}`} role="alert">
            This letter was changed in another window. Copy anything you need,
            then reload the page.
          </div>
        ) : null}
      </div>
      <Pages count={pages}>
        <div
          ref={sheet}
          className={s.sheet}
          contentEditable
          suppressContentEditableWarning
          dangerouslySetInnerHTML={opened}
          role="textbox"
          aria-multiline="true"
          aria-label="Letter"
          spellCheck
          onInput={typed}
          onBlur={() => void flush()}
          onLoadCapture={measure}
          onClick={(event) =>
            event.target instanceof HTMLImageElement
              ? choose(event.target)
              : setChosen(null)
          }
          onPaste={(event) => {
            // Words only: pasted styling would not match the page.
            event.preventDefault();
            const words = event.clipboardData.getData('text/plain');
            const images = imagesIn(event.clipboardData);
            if (!words && images.length) void addImages(images, caret());
            else document.execCommand('insertText', false, words);
          }}
          onDragStart={() => {
            moving.current = true;
            setChosen(null);
          }}
          onDragEnd={() => (moving.current = false)}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files'))
              event.preventDefault();
          }}
          onDrop={(event) => {
            // Within the page, the browser moves it.
            if (moving.current) return;
            event.preventDefault();
            const at = pointAt(event.clientX, event.clientY) ?? caret();
            const images = imagesIn(event.dataTransfer);
            if (images.length) void addImages(images, at);
            else if (event.dataTransfer.files.length)
              onStatus('Only images can be put in a letter');
            else {
              place(at);
              document.execCommand(
                'insertText',
                false,
                event.dataTransfer.getData('text/plain'),
              );
            }
          }}
        />
        {chosen ? (
          <div
            className={`${s.frame} ${s.noprint}`}
            style={{
              left: chosen.left,
              top: chosen.top,
              width: chosen.width,
              height: chosen.height,
            }}
          >
            <span title="Drag to resize" onPointerDown={resize} />
          </div>
        ) : null}
      </Pages>
      <div className={`${s.letterFoot} ${s.soft} ${s.noprint}`}>
        {template ? null : (
          <span>{batches.find((one) => one.id === letter.list_id)?.name}</span>
        )}
        <span
          role="status"
          className={
            ['Saved', 'Saving', 'Adding image'].includes(status) ? '' : s.alert
          }
        >
          {status}
        </span>
        <span>{words} words</span>
      </div>
    </>
  );
}

type Frame = {
  image: HTMLImageElement;
  left: number;
  top: number;
  width: number;
  height: number;
};

function frameOf(image: HTMLImageElement): Frame {
  const box = image.getBoundingClientRect();
  const page = image
    .closest('[contenteditable]')!
    .parentElement!.getBoundingClientRect();
  return {
    image,
    left: box.left - page.left,
    top: box.top - page.top,
    width: box.width,
    height: box.height,
  };
}

const imagesIn = (data: DataTransfer) =>
  [...data.files].filter((file) => file.type.startsWith('image/'));

/** The place in the text under the pointer. */
function pointAt(x: number, y: number): Range | null {
  if (document.caretPositionFromPoint) {
    const spot = document.caretPositionFromPoint(x, y);
    if (!spot) return null;
    const range = document.createRange();
    range.setStart(spot.offsetNode, spot.offset);
    return range;
  }
  return document.caretRangeFromPoint(x, y);
}

const LONGEST = 2400; // Sharp in print across the whole column.

/** Keeps an image, made no larger than print needs, and returns its name. */
async function storeImage(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('That image cannot be read. Use a JPG or PNG.');
  });
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas
    .getContext('2d')!
    .drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  // PNG only where it may be see-through.
  const type = /png|webp|gif/.test(file.type) ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, type, 0.92),
  );
  if (!blob) throw new Error('That image cannot be read. Use a JPG or PNG.');
  const { name, url } = await call<{ name: string; url: string }>(
    'startLetterImage',
    { type },
  );
  const sent = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': type },
    body: blob,
  });
  if (!sent.ok) throw new Error('The image was not uploaded. Try again.');
  return name;
}

/**
 * The sheets of paper, and what keeps the text off their edges. Before the text
 * come two blocks for each page: one with no width, as tall as the text area,
 * then one across the whole sheet. Lines and images flow around them.
 */
export function Pages({
  count,
  children,
}: {
  count: number;
  children: React.ReactNode;
}) {
  const pages = Array.from({ length: count }, (_, page) => page);
  return (
    <span
      className={s.pages}
      style={{ '--count': count } as React.CSSProperties}
    >
      {pages.map((page) => (
        <span key={page}>
          <span className={s.open} data-first={page === 0} />
          <span className={s.shut} />
        </span>
      ))}
      {pages.map((page) => (
        <span
          key={page}
          className={s.paper}
          style={{ top: `calc(${page} * var(--pitch))` }}
        />
      ))}
      {children}
    </span>
  );
}

/** How many pages the words reach. */
export function pagesIn(sheet: HTMLElement): number {
  const paper = sheet.previousElementSibling?.getBoundingClientRect();
  if (!paper) return 1;
  const words = document.createRange();
  words.selectNodeContents(sheet);
  const top = sheet.getBoundingClientRect().top;
  const end = words.getBoundingClientRect().bottom - top;
  // 297 for the paper and 8 for the gap, as in the stylesheet.
  return Math.max(1, Math.ceil(end / (paper.height * (305 / 297))));
}
