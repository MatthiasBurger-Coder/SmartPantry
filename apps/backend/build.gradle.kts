import javax.xml.parsers.DocumentBuilderFactory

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
    implementation("org.aspectj:aspectjweaver")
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
    testImplementation(libs.testcontainers.postgresql)
    testImplementation(libs.testcontainers.junit)
    implementation(libs.json.schema.validator)
    testRuntimeOnly(libs.h2)
    testRuntimeOnly(libs.junit.launcher)
}

tasks.test {
    useJUnitPlatform { excludeTags("mailpit", "postgres", "testcontainers") }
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

tasks.register<Test>("testcontainersTest") {
    description = "Prüft die Registrierung mit einem eigenen PostgreSQL-18-Testcontainer."
    group = "verification"
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    useJUnitPlatform { includeTags("testcontainers") }
    outputs.upToDateWhen { false }
    testLogging.exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
}

tasks.register<Test>("mailpitTest") {
    description = "Prüft den lokalen SMTP-Versand über die Mailpit-API."
    group = "verification"
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    useJUnitPlatform { includeTags("mailpit") }
    outputs.upToDateWhen { false }
}

sourceSets.main {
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

for (suite in listOf("postgres", "testcontainers")) {
    val integration = tasks.named<Test>("${suite}Test")
    val report = tasks.register<JacocoReport>("jacoco${suite.replaceFirstChar { it.uppercase() }}Report") {
        group = "verification"
        description = "Misst nur die PostgreSQL-Tests aus ${integration.name}."
        executionData(integration.get())
        sourceSets(sourceSets.main.get())
    }
    integration.configure {
        finalizedBy(report)
        doLast {
            val cases = executedCases(reports.junitXml.outputLocation.get())
            val race = cases.any { it.startsWith("concurrentRequestsHaveOneWinner(") }
            val rollback = cases.any { it.startsWith("unrelatedUniqueViolationRollsBackEntireRegistration(") }
            logger.lifecycle("$suite: ${cases.size} Testfälle, Konkurrenz=$race, Rollback=$rollback")
        }
    }
}

fun executedCases(directory: Directory): List<String> {
    val parser = DocumentBuilderFactory.newDefaultInstance().apply {
        setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
    }.newDocumentBuilder()
    return directory.asFileTree.matching { include("TEST-*.xml") }.files.flatMap { file ->
        val nodes = parser.parse(file).getElementsByTagName("testcase")
        (0 until nodes.length).map { nodes.item(it) as org.w3c.dom.Element }
    }.filter { it.getElementsByTagName("skipped").length == 0 }.map { it.getAttribute("name") }
}

// Separat ausführen, damit auch NO-SOURCE keinen grünen Push liefert.
tasks.register("checkPush") {
    group = "verification"
    dependsOn(tasks.test)
    val results = tasks.test.get().reports.junitXml.outputLocation
    doLast {
        val count = executedCases(results.get()).size
        check(count > 0) { "Keine JUnit-Tests ausgeführt" }
        logger.lifecycle("JUnit: $count Testfälle")
    }
}

// Isolierter Pilot. Der JUnit-Adapter gehört nur auf den PIT-Klassenpfad.
val pit = configurations.create("pit")
dependencies {
    pit("org.pitest:pitest-command-line:1.31.1")
    pit("org.pitest:pitest-junit5-plugin:1.2.3")
}
fun validationMutationTest(name: String, report: String, target: String, tests: String,
                          domain: String = "registration", mutators: String = "NEGATE_CONDITIONALS") = tasks.register<JavaExec>(name) {
    group = "verification"
    description = "Prüft $target mit PIT und JUnit."
    dependsOn(tasks.testClasses)
    classpath = sourceSets.test.get().runtimeClasspath + pit
    mainClass = "org.pitest.mutationtest.commandline.MutationCoverageReport"
    args("--reportDir", layout.buildDirectory.dir("reports/$report").get().asFile,
         "--targetClasses", "de.smartpantry.$domain.$target",
         "--targetTests", "de.smartpantry.$domain.$tests",
         "--sourceDirs", "src/main/java", "--outputFormats", "XML,HTML",
         "--mutators", mutators, "--excludedMethods", "canonicalEmail,phone,blank,<init>")
}

validationMutationTest("pitRegistration", "pit-registration", "RegistrationValidation", "RegistrationServiceTest")
validationMutationTest("pitProfile", "pit-profile", "Profile", "ProfileTest")
validationMutationTest("pitShoppingCard", "pit-shopping-card", "CardAction", "CardActionTest",
    "shopping", "NEGATE_CONDITIONALS,CONDITIONALS_BOUNDARY,TRUE_RETURNS,FALSE_RETURNS,NULL_RETURNS,EMPTY_RETURNS")
validationMutationTest("pitShoppingSync", "pit-shopping-sync", "ShoppingFieldOrder", "ShoppingSyncTest",
    "shopping", "NEGATE_CONDITIONALS,CONDITIONALS_BOUNDARY,TRUE_RETURNS,FALSE_RETURNS,NULL_RETURNS")

val swaggerAssets by configurations.creating
dependencies {
    swaggerAssets("org.webjars:swagger-ui:5.36.0") { isTransitive = false }
}
tasks.processResources {
    from({ zipTree(swaggerAssets.singleFile) }) {
        include("**/swagger-ui.css", "**/swagger-ui-bundle.js")
        eachFile { path = "api-docs/$name" }
        includeEmptyDirs = false
    }
    doLast { check(destinationDir.resolve("openapi.json").isFile) { "contracts/openapi.json fehlt" } }
}
