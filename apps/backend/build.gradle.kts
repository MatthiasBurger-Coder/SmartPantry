plugins {
    java
    jacoco
    alias(libs.plugins.spring.boot)
}

group = "de.smartpantry"
version = "0.0.1-SNAPSHOT"

java {
    toolchain.languageVersion = JavaLanguageVersion.of(25)
}

repositories {
    mavenCentral()
}

dependencies {
    implementation(platform(libs.spring.boot.bom))
    implementation(libs.spring.boot.webmvc)
    implementation(libs.aspectj)
    implementation(libs.spring.boot.actuator)
    implementation(libs.spring.boot.jdbc)
    implementation(libs.spring.boot.mail)
    implementation(libs.security.crypto)
    runtimeOnly(libs.bcprov)
    runtimeOnly(libs.postgresql)

    testImplementation(libs.spring.boot.test) {
        exclude(group = "org.mockito")
    }
    testImplementation(libs.archunit)
    testImplementation(libs.json.schema.validator)
    testRuntimeOnly(libs.h2)
    testRuntimeOnly(libs.junit.launcher)
}

tasks.test {
    useJUnitPlatform { excludeTags("mailpit", "postgres") }
    // Der reguläre Build läuft ohne SMTP.
    environment.remove("SPRING_MAIL_HOST")
}

tasks.register<Test>("postgresTest") {
    description = "Prüft die Registrierung mit PostgreSQL 18."
    group = "verification"
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    useJUnitPlatform { includeTags("postgres") }
    outputs.upToDateWhen { false }
}

tasks.register<Test>("mailpitTest") {
    description = "Prüft den lokalen SMTP-Versand über die Mailpit-API."
    group = "verification"
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    useJUnitPlatform { includeTags("mailpit") }
    outputs.upToDateWhen { false }
}

sourceSets.test {
    resources.srcDir(projectDir.resolve("../../contracts").canonicalFile)
}

jacoco {
    toolVersion = libs.versions.jacoco.get()
}

tasks.withType<JacocoReport>().configureEach {
    reports {
        xml.required = true
        html.required = true
    }
}

tasks.test {
    finalizedBy(tasks.jacocoTestReport)
}

val postgresTest = tasks.named<Test>("postgresTest")
val jacocoPostgresReport = tasks.register<JacocoReport>("jacocoPostgresReport") {
    group = "verification"
    description = "Misst nur die Ausführung der PostgreSQL-Tests."
    executionData(postgresTest.get())
    sourceSets(sourceSets.main.get())
}

postgresTest.configure {
    finalizedBy(jacocoPostgresReport)
}
