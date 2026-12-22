import { Shield } from './Shell';

export function Radar() {
  return <div className="radar-card" aria-hidden="true">
    <div className="radar-caption"><span className="radar-caption-dot"/> REPOSITORY ANALYSIS <span>ILLUSTRATION</span></div>
    <div className="radar-field">
      <div className="radar-cross x"/><div className="radar-cross y"/>
      <div className="radar-ring ring-outer"/><div className="radar-ring ring-middle"/><div className="radar-ring ring-inner"/>
      <div className="radar-sweep"/>
      <span className="radar-point point-a"/><span className="radar-point point-b"/><span className="radar-point point-c"/>
      <div className="radar-core"><Shield/></div>
      <span className="radar-tag tag-a"><i/> Secrets</span><span className="radar-tag tag-b"><i/> Dependencies</span><span className="radar-tag tag-c"><i/> Code</span>
    </div>
    <div className="radar-bottom"><span>Source inspection</span><span className="radar-line"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></span><span>Read-only</span></div>
  </div>;
}
