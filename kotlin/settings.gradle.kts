pluginManagement {
    repositories {
        // A Google Maven outage must not block Kotlin artifacts on Central.
        google { content { excludeGroupAndSubgroups("org.jetbrains") } }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google { content { excludeGroupAndSubgroups("org.jetbrains") } }
        mavenCentral()
    }
}

rootProject.name = "ui-kotlin-checks"

include(":parser-tests")
includeBuild("../packages/ui-kotlin")
