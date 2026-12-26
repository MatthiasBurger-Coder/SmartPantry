plugins {
    java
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
    implementation(libs.spring.boot.actuator)
    implementation(libs.spring.boot.jdbc)
    runtimeOnly(libs.postgresql)

    testImplementation(libs.spring.boot.test) {
        exclude(group = "org.mockito")
    }
    testRuntimeOnly(libs.h2)
    testRuntimeOnly(libs.junit.launcher)
}

tasks.test {
    useJUnitPlatform()
}
