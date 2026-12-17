/* Empty-state illustration — a stack of documents with a search glass, in
   the app's own coral/blue accents. Static, lightweight SVG with a couple
   of CSS-driven floating accents, replacing the old three.js scene (which
   pulled the whole library into this one component's JS chunk). */
export default function EmptyIllustration({ size = 120 }) {
  return (
    <svg
      className="ta-emptyart"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="60" cy="60" r="52" fill="#FBEDE8" />
      <rect x="34" y="40" width="40" height="50" rx="6" fill="#fff" stroke="#E8603C" strokeWidth="2.5" />
      <line x1="42" y1="54" x2="66" y2="54" stroke="#F0B6A3" strokeWidth="3" strokeLinecap="round" />
      <line x1="42" y1="64" x2="66" y2="64" stroke="#F0B6A3" strokeWidth="3" strokeLinecap="round" />
      <line x1="42" y1="74" x2="58" y2="74" stroke="#F0B6A3" strokeWidth="3" strokeLinecap="round" />
      <circle className="ta-emptyart__glass" cx="78" cy="78" r="14" fill="#fff" stroke="#4267C7" strokeWidth="4" />
      <line className="ta-emptyart__glass" x1="88" y1="88" x2="98" y2="98" stroke="#4267C7" strokeWidth="5" strokeLinecap="round" />
      <circle className="ta-emptyart__dot ta-emptyart__dot--1" cx="24" cy="30" r="3" fill="#4267C7" />
      <circle className="ta-emptyart__dot ta-emptyart__dot--2" cx="96" cy="26" r="2.5" fill="#E8603C" />
      <circle className="ta-emptyart__dot ta-emptyart__dot--3" cx="20" cy="88" r="2.5" fill="#E8603C" />
    </svg>
  );
}
