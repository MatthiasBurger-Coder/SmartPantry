package de.smartpantry.registration;

import java.sql.Connection;

import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationContext;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.equivalentTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.junit.jupiter.api.Assertions.*;

class RegistrationArchitectureTest {
    private static final ArchRule CORE_RULE = noClasses()
            .that().doNotHaveFullyQualifiedName(JdbcAccountStore.class.getName())
            .and().doNotHaveFullyQualifiedName(RegistrationConfiguration.class.getName())
            .should().dependOnClassesThat(
                    resideInAnyPackage("org.springframework..", "java.sql..", "javax.sql..", "org.postgresql..")
                            .or(equivalentTo(JdbcAccountStore.class))
                            .or(equivalentTo(RegistrationConfiguration.class)));

    @Test
    void checksRegistrationCoreAndPorts() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackagesOf(Registration.class);
        for (Class<?> required : new Class<?>[]{Registration.class, RegistrationService.class,
                RegistrationValidation.class, RegistrationService.AccountStore.class,
                RegistrationService.PasswordHasher.class, JdbcAccountStore.class, RegistrationConfiguration.class}) {
            assertTrue(classes.contain(required), required.getName());
        }
        System.out.printf("ArchUnit: %s (%d Klassen)%n", Registration.class.getPackageName(), classes.size());
        CORE_RULE.check(classes);
    }

    record SpringLeak(ApplicationContext context) {}
    record JdbcLeak(Connection connection) {}
    record AdapterLeak(JdbcAccountStore store) {}
    record Clean(RegistrationService.AccountStore store) {}

    @Test
    void detectsEachForbiddenEdgeAndAcceptsPort() {
        assertForbidden(SpringLeak.class, ApplicationContext.class);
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
