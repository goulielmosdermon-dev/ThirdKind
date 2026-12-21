'use client';

import { useRef, useState } from 'react';

import { useCrm } from './client';
import s from './crm.module.css';

const TOGETHER = 3_000_000; // Characters in one request; the host allows 4.5 MB.

/** One batch's logos: drop SVGs anywhere here, tick to delete. */
export function LogoFolder({ list }: { list: string }) {
  const { state, act, notify } = useCrm();
  const picker = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(new Set<string>());
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);

  const logos = state.logos
    .filter((one) => one.list_id === list)
    .sort((a, b) => a.name.localeCompare(b.name));
  const chosen = logos.filter((one) => picked.has(one.id));
  // The last number stays readable while the bar slides away.
  const [count, setCount] = useState(0);
  if (chosen.length && chosen.length !== count) setCount(chosen.length);

  const add = async (files: File[]) => {
    const svgs = files.filter((file) => /\.svg$/i.test(file.name));
    if (!svgs.length) {
      if (files.length) notify('Only SVG files can be added here');
      return;
    }
    setBusy('Adding');
    const groups: { name: string; svg: string }[][] = [[]];
    let size = 0;
    for (const file of svgs) {
      const svg = await file.text();
      if (size && size + svg.length > TOGETHER) {
        groups.push([]);
        size = 0;
      }
      size += svg.length;
      groups.at(-1)!.push({ name: file.name, svg });
    }
    let added = 0;
    for (const group of groups) {
      const done = await act<{ added: number }>('addLogos', {
        list_id: list,
        files: group,
      });
      // The reason is already on screen.
      if (!done) return setBusy('');
      added += done.added;
    }
    setBusy('');
    const left = files.length - svgs.length;
    notify(
      `${added} ${added === 1 ? 'logo' : 'logos'} added${left ? `. ${left} left out: only SVG files` : ''}`,
    );
  };

  const remove = async () => {
    setBusy('Deleting');
    const done = await act<{ deleted: number }>('deleteLogos', {
      logos: chosen.map((one) => ({ id: one.id, base: one.version })),
    });
    setBusy('');
    if (!done) return;
    setPicked(new Set());
    notify(
      done.deleted === 1
        ? '1 logo deleted. Undo brings it back'
        : `${done.deleted} logos deleted. Undo brings them back`,
    );
  };

  return (
    <div
      className={s.logos}
      data-over={over}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!busy) void add([...event.dataTransfer.files]);
      }}
    >
      <div className={s.logoTools}>
        {logos.length ? (
          <label className={s.pickAll}>
            <input
              type="checkbox"
              checked={chosen.length === logos.length}
              onChange={() =>
                setPicked(
                  chosen.length === logos.length
                    ? new Set()
                    : new Set(logos.map((one) => one.id)),
                )
              }
            />
            Select all {logos.length}
          </label>
        ) : null}
        <button
          type="button"
          className={s.button}
          disabled={Boolean(busy)}
          onClick={() => picker.current?.click()}
        >
          {busy === 'Adding' ? 'Adding' : 'Add SVGs'}
        </button>
        <span className={s.soft}>or drop them here</span>
        <input
          ref={picker}
          type="file"
          accept=".svg,image/svg+xml"
          multiple
          hidden
          onChange={(event) => {
            void add([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
      </div>
      <div className={s.cards}>
        {logos.map((one) => {
          const address = `/CRM/api/logo?id=${encodeURIComponent(one.id)}`;
          return (
            <div
              key={one.id}
              className={s.slot}
              data-picked={picked.has(one.id)}
            >
              <label className={s.pick}>
                <input
                  type="checkbox"
                  aria-label={`Select ${one.name}`}
                  checked={picked.has(one.id)}
                  onChange={() => {
                    const next = new Set(picked);
                    if (!next.delete(one.id)) next.add(one.id);
                    setPicked(next);
                  }}
                />
              </label>
              <a
                className={s.logo}
                href={address}
                target="_blank"
                rel="noreferrer"
                title={`Open ${one.name}`}
              >
                <span>
                  {/* Private, and already as small as it gets. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={address} alt="" loading="lazy" />
                </span>
                <span className={s.clip}>{one.name}</span>
              </a>
            </div>
          );
        })}
      </div>
      <div
        className={s.actions}
        role="toolbar"
        aria-label="Selected logos"
        data-open={chosen.length > 0}
        inert={!chosen.length}
      >
        <span>{count} selected</span>
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void remove()}
        >
          {busy === 'Deleting' ? 'Deleting' : 'Delete'}
        </button>
        <button type="button" onClick={() => setPicked(new Set())}>
          Clear
        </button>
      </div>
    </div>
  );
}
