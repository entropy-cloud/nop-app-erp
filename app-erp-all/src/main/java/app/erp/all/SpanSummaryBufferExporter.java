/*
 * R1.3 (plan 2712) proof-side CDI exporter: delegate host OTel spans into the
 * platform SpanSummaryBuffer so DevTrace.getTrace can restore span trees in the
 * real Quarkus runtime. Diagnostic-only; no application behavior change.
 */
package app.erp.all;

import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import io.nop.observability.trace.SpanSummaryBuffer;
import jakarta.enterprise.context.ApplicationScoped;

import java.util.Collection;

@ApplicationScoped
public class SpanSummaryBufferExporter implements SpanExporter {

    @Override
    public CompletableResultCode export(Collection<SpanData> spans) {
        return SpanSummaryBuffer.instance().export(spans);
    }

    @Override
    public CompletableResultCode flush() {
        return SpanSummaryBuffer.instance().flush();
    }

    @Override
    public CompletableResultCode shutdown() {
        return SpanSummaryBuffer.instance().shutdown();
    }
}
