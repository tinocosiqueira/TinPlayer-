const { withAppBuildGradle } = require("expo/config-plugins");

module.exports = function withDebugBundle(config) {
  return withAppBuildGradle(config, (config) => {
    const gradle = config.modResults.contents;
    const reactBlock = /react\s*\{([\s\S]*?)\n\}/m;
    if (!reactBlock.test(gradle)) {
      throw new Error("Não foi possível localizar o bloco react {} em android/app/build.gradle");
    }
    if (/debuggableVariants\s*=\s*\[\s*\]/.test(gradle)) return config;
    config.modResults.contents = gradle.replace(reactBlock, (_match, body) => {
      return `react {${body}\n    // Inclui o bundle JavaScript também no APK debug compartilhável.\n    debuggableVariants = []\n}`;
    });
    return config;
  });
};
