// ui-kotlin: the Jetpack Compose / Compose Multiplatform renderer of the UI
// dialect (issue #32).

pluginManagement {
    repositories {
        // A Google Maven outage must not block Kotlin artifacts on Central.
        google { content { excludeGroupAndSubgroups("org.jetbrains") } }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    versionCatalogs {
        create("libs") {
            from(files("../../kotlin/gradle/libs.versions.toml"))
        }
    }
    repositories {
        google { content { excludeGroupAndSubgroups("org.jetbrains") } }
        mavenCentral()
    }
}

rootProject.name = "ui-kotlin"
