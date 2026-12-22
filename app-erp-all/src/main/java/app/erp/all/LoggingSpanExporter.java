package app.erp.all;

import io.opentelemetry.context.Context;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Named;
import org.jboss.logging.Logger;

import java.util.Collection;

/**
 * WI20 trace 试点：Quarkus 4 的 quarkus-opentelemetry 不再内置 logging exporter，
 * 用最小 CDI SpanExporter 把 span（含 traceId）逐条写进 stdout 日志。
 */
@ApplicationScoped
@Named("logging")
public class LoggingSpanExporter implements SpanExporter {
    private static final Logger LOG = Logger.getLogger(LoggingSpanExporter.class);

    @Override
    public CompletableResultCode export(Collection<SpanData> spans) {
        for (SpanData span : spans) {
            LOG.infof("OTEL-TRACE traceId=%s spanId=%s parentSpanId=%s name=%s kind=%s durationMs=%s",
                    span.getTraceId(), span.getSpanId(), span.getParentSpanId(), span.getName(),
                    span.getKind(), (span.getEndEpochNanos() - span.getStartEpochNanos()) / 1_000_000);
        }
        return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode flush() {
        return CompletableResultCode.ofSuccess();
    }

    @Override
    public CompletableResultCode shutdown() {
        return CompletableResultCode.ofSuccess();
    }
}
