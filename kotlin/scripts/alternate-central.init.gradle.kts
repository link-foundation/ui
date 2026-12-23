// Use Sonatype's other Central endpoint for one read-only test attempt.
// Apply to included builds too, without redirecting Google, the plugin
// portal, staging repositories or any developer-configured mirror.
settingsEvaluated {
    listOf(pluginManagement.repositories, dependencyResolutionManagement.repositories).forEach { repos ->
        repos.withType<MavenArtifactRepository>().all {
            if (url.toString().trimEnd('/') == "https://repo.maven.apache.org/maven2") {
                setUrl("https://repo1.maven.org/maven2/")
            }
        }
    }
}
