// The multiplatform and JVM marker POMs point to this same implementation.
// Resolve it directly on CI so a missing marker cannot block a pinned build.
beforeSettings {
    pluginManagement.resolutionStrategy.eachPlugin {
        when (requested.id.id) {
            "org.jetbrains.kotlin.multiplatform", "org.jetbrains.kotlin.jvm" ->
                requested.version?.let { useModule("org.jetbrains.kotlin:kotlin-gradle-plugin:$it") }
        }
    }
}
