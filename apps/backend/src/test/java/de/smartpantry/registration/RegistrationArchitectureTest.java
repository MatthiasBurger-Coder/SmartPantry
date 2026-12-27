package de.smartpantry.registration;

import java.sql.Connection;
import org.slf4j.Logger;
import de.smartpantry.logging.AppLogger;

import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationContext;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.equivalentTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.junit.jupiter.api.Assertions.*;

class RegistrationArchitectureTest {
    private static final ArchRule CORE_RULE = noClasses()
            .that().doNotHaveFullyQualifiedName(JdbcAccountStore.class.getName())
            .and().doNotHaveFullyQualifiedName(RegistrationConfiguration.class.getName())
            .should().dependOnClassesThat(
                    resideInAnyPackage("org.slf4j..", "org.springframework..", "java.sql..", "javax.sql..", "org.postgresql..")
                            .or(resideInAnyPackage("de.smartpantry.logging..")
                                    .and(not(equivalentTo(AppLogger.class).or(equivalentTo(AppLogger.Failure.class)))))
                            .or(equivalentTo(JdbcAccountStore.class))
                            .or(equivalentTo(RegistrationConfiguration.class)));

    private static final ArchRule DOMAIN_RULE = noClasses()
            .should().dependOnClassesThat().resideInAPackage("..logging..");

    @Test
    void checksRegistrationCoreAndPorts() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackagesOf(Registration.class, de.smartpantry.replay.Idempotency.class);
        for (Class<?> required : new Class<?>[]{Registration.class, RegistrationService.class,
                RegistrationValidation.class, RegistrationService.AccountStore.class,
                RegistrationService.PasswordHasher.class, JdbcAccountStore.class, RegistrationConfiguration.class}) {
            assertTrue(classes.contain(required), required.getName());
        }
        System.out.printf("ArchUnit: %s (%d Klassen)%n", Registration.class.getPackageName(), classes.size());
        CORE_RULE.check(classes);
        DOMAIN_RULE.check(classes.that(equivalentTo(RegistrationValidation.class).or(resideInAnyPackage("..domain.."))));
    }

    record DomainLeak(AppLogger logger) {}
    record SpringLeak(ApplicationContext context) {}
    record LoggerLeak(Logger logger) {}
    record SinkLeak(de.smartpantry.logging.ClientSink sink) {}
    record JdbcLeak(Connection connection) {}
    record AdapterLeak(JdbcAccountStore store) {}
    record Clean(RegistrationService.AccountStore store) {}

    @Test
    void detectsEachForbiddenEdgeAndAcceptsPort() {
        var domain = new ClassFileImporter().importClasses(DomainLeak.class);
        CORE_RULE.check(domain);
        assertThrows(AssertionError.class, () -> DOMAIN_RULE.check(domain));
        assertForbidden(SpringLeak.class, ApplicationContext.class);
        assertForbidden(LoggerLeak.class, Logger.class);
        assertForbidden(SinkLeak.class, de.smartpantry.logging.ClientSink.class);
        assertForbidden(JdbcLeak.class, Connection.class);
        assertForbidden(AdapterLeak.class, JdbcAccountStore.class);
        CORE_RULE.check(new ClassFileImporter().importClasses(Clean.class));
    }

    private void assertForbidden(Class<?> source, Class<?> target) {
        var fixture = new ClassFileImporter().importClasses(source);
        var failure = assertThrows(AssertionError.class, () -> CORE_RULE.check(fixture));
        assertTrue(failure.getMessage().contains(source.getName()), failure::getMessage);
        assertTrue(failure.getMessage().contains(target.getName()), failure::getMessage);
    }
}
