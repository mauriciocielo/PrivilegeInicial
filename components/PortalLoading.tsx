export function MetricPlaceholders() {
  return <div role="status" className="saas-bento-kpi-grid" aria-label="Carregando indicadores">
    {[0,1,2,3].map(i => <div className="portal-placeholder" key={i} aria-hidden="true">
      <span className="skeleton" /><span className="skeleton" />
    </div>)}
  </div>;
}

export default function PortalLoading() {
  return <div className="page-body" aria-busy="true">
    <div className="skeleton portal-loading-title" />
    <MetricPlaceholders />
    <div className="portal-placeholder portal-loading-content" aria-hidden="true">
      {[0,1,2,3,4].map(i => <span className="skeleton" key={i} />)}
    </div>
  </div>;
}
