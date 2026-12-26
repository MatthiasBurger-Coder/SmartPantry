package de.smartpantry.telemetry;

import de.smartpantry.telemetry.application.AppLogger;
import de.smartpantry.telemetry.application.AppLogger.*;
import de.smartpantry.telemetry.application.ReceiveLogs;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.time.Instant;
import java.util.UUID;

@Configuration(proxyBeanMethods = false)
class RequestLogging implements WebMvcConfigurer, HandlerInterceptor {
    static final String HEADER = "X-Correlation-ID";
    private final AppLogger logger;

    RequestLogging(AppLogger logger) {
        this.logger = logger;
    }

    @Bean
    ReceiveLogs receiveLogs() {
        return new ReceiveLogs(logger);
    }

    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**").excludePathPatterns(TelemetryController.PATH);
    }


    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception error) {
        if (error != null || response.getStatus() >= 400) {
            logger.safely(new Event(UUID.randomUUID(), Instant.now(), Source.backend, Code.REQUEST_FAILED,
                    (UUID) request.getAttribute(HEADER)));
        }
    }
}

@RestControllerAdvice
class FailureAdvice {
    @ExceptionHandler(IllegalStateException.class)
    ResponseEntity<Void> failed() {
        return ResponseEntity.internalServerError().build();
    }
}

@Aspect
@org.springframework.stereotype.Component
class SlowRequestAspect {
    private final AppLogger logger;

    SlowRequestAspect(AppLogger logger) {
        this.logger = logger;
    }

    @org.aspectj.lang.annotation.Around("within(@org.springframework.web.bind.annotation.RestController *) && !within(de.smartpantry.telemetry..*)")
    Object time(org.aspectj.lang.ProceedingJoinPoint invocation) throws Throwable {
        long start = System.nanoTime();
        Object result = invocation.proceed();
        if (System.nanoTime() - start > 2_000_000_000L)
            logger.safely(new Event(UUID.randomUUID(), Instant.now(), Source.backend, Code.SLOW_REQUEST, null));
        return result;
    }
}
