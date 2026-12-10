import veloMark from '../../assets/velo-mark.svg';

export default function VeloStrip({ note }) {
  return (
    <div className="velo-strip">
      <div className="velo-strip__brandmark">
        <img src={veloMark} alt="" className="velo-strip__mark" />
        <span>Velo</span>
        <span className="velo-strip__brand">Powered by Ccentrik</span>
      </div>
      {note && <span className="velo-strip__note">{note}</span>}
    </div>
  );
}
