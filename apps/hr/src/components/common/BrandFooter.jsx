import ariseMark from '../../assets/arise-mark.svg';

export default function BrandFooter({ note }) {
  return (
    <div className="app-footer">
      <div className="app-footer__brandmark">
        <img src={ariseMark} alt="" className="app-footer__mark" />
        <span>ARISE</span>
        <span className="app-footer__brand">by Ccentrik</span>
      </div>
      {note && <span className="app-footer__note">{note}</span>}
    </div>
  );
}
