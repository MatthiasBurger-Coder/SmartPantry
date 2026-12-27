package de.smartpantry;

import java.util.UUID;

import de.smartpantry.logging.AppLogger;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.aspectj.lang.annotation.AfterThrowing;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.servlet.AsyncHandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration(proxyBeanMethods = false)
class RequestLogging implements WebMvcConfigurer, AsyncHandlerInterceptor {
    private static final String KEY = RequestLogging.class.getName();

    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    // Request-Lebensdauer statt eigener ThreadLocal-Bindung. Spring bindet den
    // Kontext auch für Callable und beim erneuten Dispatch und löst ihn danach.
    @Override public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getAttribute(CorrelationFilter.HEADER) instanceof String id) {
            request.setAttribute(KEY, UUID.fromString(id));
        }
        return true;
    }

    @Override public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                          Object handler, Exception exception) {
        request.removeAttribute(KEY);
    }

    static UUID correlationId(HttpServletRequest request) {
        return (UUID) request.getAttribute(KEY);
    }
}

@RestControllerAdvice(basePackages = "de.smartpantry")
class FailureAdvice {
    private final AppLogger logger;

    FailureAdvice(AppLogger logger) { this.logger = logger; }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Void> failed(Exception exception, HttpServletRequest request) throws Exception {
        // Bereits klassifizierte MVC-Fehler behalten ihre HTTP-Semantik.
        if (exception instanceof ErrorResponse) throw exception;
        logger.error(AppLogger.Failure.REQUEST_FAILED, RequestLogging.correlationId(request));
        return ResponseEntity.internalServerError().build();
    }
}

@Aspect
@org.springframework.stereotype.Component
class ScheduledFailureAspect {
    private final AppLogger logger;

    ScheduledFailureAspect(AppLogger logger) { this.logger = logger; }

    @AfterThrowing("@annotation(org.springframework.scheduling.annotation.Scheduled)")
    void failed() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)
                || RequestLogging.correlationId(attributes.getRequest()) == null) {
            logger.error(AppLogger.Failure.OPERATION_FAILED, null);
        }
    }
}
