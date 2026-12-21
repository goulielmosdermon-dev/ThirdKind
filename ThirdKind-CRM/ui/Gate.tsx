import s from './crm.module.css';

/** The sign-in, shown for anything in the CRM until the password is right. */
export function Gate({
  next,
  wrong,
  locked,
}: {
  next: string;
  wrong: boolean;
  locked: boolean;
}) {
  return (
    <main className={s.root}>
      <form className={s.gate} action="/CRM/api/sign-in" method="post">
        <h1>CRM</h1>
        <input type="hidden" name="next" value={next} />
        <input
          type="password"
          name="password"
          aria-label="Password"
          placeholder="Password"
          autoComplete="current-password"
          autoFocus
          required
        />
        {wrong ? <p className={s.alert}>That password is not right.</p> : null}
        {locked ? (
          <p className={s.alert}>Too many tries. Wait fifteen minutes.</p>
        ) : null}
        <button type="submit" className={`${s.button} ${s.primary}`}>
          Sign in
        </button>
      </form>
    </main>
  );
}

export function Notice({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className={s.root}>
      <div className={s.gate}>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

/** Asks the owner before ChatGPT is let in. */
export function Allow({ asked, where }: { asked: string; where: string }) {
  return (
    <main className={s.root}>
      <form className={s.gate} action="/CRM/api/oauth/authorize" method="post">
        <h1>Connect ChatGPT</h1>
        <p>
          {where} is asking to read and update this CRM. It cannot send email or
          approve drafts. Only allow this if you started it yourself.
        </p>
        <input type="hidden" name="asked" value={asked} />
        <button
          type="submit"
          name="answer"
          value="allow"
          className={`${s.button} ${s.primary}`}
        >
          Allow
        </button>
        <button type="submit" name="answer" value="deny" className={s.button}>
          Do not allow
        </button>
      </form>
    </main>
  );
}
