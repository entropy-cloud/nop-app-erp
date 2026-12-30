/**
 * R3.4（nop-entropy plan 2723）：per-request trace 关联条目采集 helper。
 * 业务 XHR 必须经 runGqlTrace（勿用裸 page.evaluate XHR），否则 traceEvidence
 * 缺条目（failureRequest 判定为 no-request-correlation）。
 * 条目：{ interactionId, interactionKind, op, traceId, requestId, status }。
 * requestId 仅在入站 nop-id 回显时非 null（缺失即 null，不伪造）。
 */
export const TRACE_EVIDENCE_BOOT = `(function(){
  if (window.__fluxTraceEvidence) return 'already';
  window.__fluxTraceEvidence = [];
  window.__fluxTraceSeq = 0;
  window.__fluxRunGqlTrace = function(query, kind, op) {
    var x = new XMLHttpRequest();
    x.open('POST', '/graphql', false);
    x.setRequestHeader('Content-Type', 'application/json');
    var t = null;
    try {
      var s = JSON.parse(sessionStorage.getItem('auth:v2') || '{}');
      t = s.state && s.state.token && s.state.token.accessToken;
    } catch (e) {}
    if (t) x.setRequestHeader('Authorization', 'Bearer ' + t);
    x.send(JSON.stringify({ query: query }));
    var tp = x.getResponseHeader('traceparent');
    var tid = null;
    if (tp) { var p = tp.split('-'); if (p.length >= 3) tid = p[1]; }
    window.__fluxTraceEvidence.push({
      interactionId: ++window.__fluxTraceSeq,
      interactionKind: kind || 'business',
      op: op || (query.match(/\\w+__\\w+/) || [''])[0],
      traceId: tid,
      requestId: null,
      status: x.status
    });
    return x.responseText;
  };
  return 'booted';
})()`;

export async function bootTraceEvidence(page: any) {
  return await page.evaluate(TRACE_EVIDENCE_BOOT);
}

export async function runGqlTrace(page: any, query: string, op?: string) {
  const kind = 'business';
  const call = 'window.__fluxRunGqlTrace(' + JSON.stringify(query) + ",'business'," + JSON.stringify(op || '') + ')';
  return await page.evaluate(call);
}
