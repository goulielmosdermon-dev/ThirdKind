export function CollabFooter({ centered = false }: { centered?: boolean }) {
  return (
    <footer
      className={`collab-section collab-footer${centered ? ' text-center' : ''}`}
    >
      <a
        className="collab-copy"
        href="https://thirdkindcreative.com"
        target="_blank"
        rel="noopener noreferrer"
      >
        thirdkindcreative.com
      </a>
    </footer>
  );
}
