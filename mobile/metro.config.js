// Metro: the app reuses the website's pure logic straight from ../src/lib (formulas,
// budgets, cash, analytics, parsers, validation), so both calculate exactly alike.
//  - "@/…" resolves to ../src/… (the website's alias, used inside those shared files);
//  - packages imported by shared files resolve from this app's node_modules;
//  - "lucide-react" (web icons in lib/constants.tsx) becomes "lucide-react-native".
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const projectRoot = __dirname;
const webRoot = path.resolve(projectRoot, "..");
const sharedSrc = path.join(webRoot, "src");

const config = getDefaultConfig(projectRoot);
// Only pure, React-free web files are shared: src/lib and the report helpers.
config.watchFolders = [path.join(sharedSrc, "lib"), path.join(sharedSrc, "components", "reports")];
config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];

const anchor = path.join(projectRoot, "src", "index.ts"); // resolve shared files' packages as if from the app
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  if (moduleName.startsWith("@/")) {
    return resolve(context, path.join(sharedSrc, moduleName.slice(2)), platform);
  }
  const fromShared = context.originModulePath.startsWith(sharedSrc + path.sep);
  if (moduleName === "lucide-react") moduleName = "lucide-react-native";
  if (fromShared && !moduleName.startsWith(".") && !path.isAbsolute(moduleName)) {
    return resolve({ ...context, originModulePath: anchor }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: "./src/global.css" });
