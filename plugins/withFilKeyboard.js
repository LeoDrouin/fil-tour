/**
 * Adds the Fil keyboard to the iPhone app: a keyboard extension target
 * ("FilKeyboardExtension", com.fil.app.keyboard) built from
 * modules/fil-keyboard/ios-extension, sharing the app group with the app
 * (the app writes its settings there, see modules/fil-keyboard).
 * Android needs nothing here: the module's own manifest declares the keyboard.
 *
 * Modeled on expo-share-intent's share extension target, which the app already uses.
 */
const fs = require('fs');
const path = require('path');
const { withXcodeProject, withEntitlementsPlist } = require('expo/config-plugins');

// Not "FilKeyboard": that is the app-side pod's Swift module (modules/fil-keyboard/ios),
// and a target of the same name hides it from the app ("cannot find
// 'FilKeyboardModule' in scope" in ExpoModulesProvider.swift).
const NAME = 'FilKeyboardExtension';
const APP_GROUP = 'group.com.fil.app';
const SOURCE = 'KeyboardViewController.swift';
const INFO = `${NAME}-Info.plist`;
const ENTITLEMENTS = `${NAME}.entitlements`;

function infoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>Fil</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionAttributes</key>
    <dict>
      <key>IsASCIICapable</key>
      <false/>
      <key>PrefersRightToLeft</key>
      <false/>
      <key>PrimaryLanguage</key>
      <string>fr-FR</string>
      <key>RequestsOpenAccess</key>
      <true/>
    </dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.keyboard-service</string>
    <key>NSExtensionPrincipalClass</key>
    <string>$(PRODUCT_MODULE_NAME).KeyboardViewController</string>
  </dict>
</dict>
</plist>
`;
}

function entitlements() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${APP_GROUP}</string>
  </array>
</dict>
</plist>
`;
}

const withKeyboardTarget = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const root = config.modRequest.platformProjectRoot;
    const dir = path.join(root, NAME);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(config.modRequest.projectRoot, 'modules', 'fil-keyboard', 'ios-extension', SOURCE), path.join(dir, SOURCE));
    fs.writeFileSync(path.join(dir, INFO), infoPlist());
    fs.writeFileSync(path.join(dir, ENTITLEMENTS), entitlements());

    if (project.pbxTargetByName(NAME)) return config;
    const bundleId = `${config.ios?.bundleIdentifier ?? 'com.fil.app'}.keyboard`;

    const group = project.addPbxGroup([SOURCE, INFO, ENTITLEMENTS], NAME, NAME);
    const groups = project.hash.project.objects.PBXGroup;
    Object.keys(groups).forEach((key) => {
      if (typeof groups[key] === 'object' && groups[key].name === undefined && groups[key].path === undefined) project.addToPbxGroup(group.uuid, key);
    });

    const objects = project.hash.project.objects;
    objects.PBXTargetDependency = objects.PBXTargetDependency || {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};

    const target = project.addTarget(NAME, 'app_extension', NAME);
    project.addBuildPhase([SOURCE], 'PBXSourcesBuildPhase', 'Sources', target.uuid);
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);

    // The app's team signs the keyboard too (none in the simulator build).
    let team = null;
    const configurations = project.pbxXCBuildConfigurationSection();
    for (const key in configurations) {
      const s = configurations[key].buildSettings;
      const product = s?.PRODUCT_NAME?.replace(/"/g, '');
      if (product && !/Extension|Widget|Keyboard/.test(product) && s.DEVELOPMENT_TEAM) team = s.DEVELOPMENT_TEAM.replace(/"/g, '');
    }
    for (const key in configurations) {
      const settings = configurations[key].buildSettings;
      if (!settings || settings.PRODUCT_NAME !== `"${NAME}"`) continue;
      Object.assign(settings, {
        CLANG_ENABLE_MODULES: 'YES',
        INFOPLIST_FILE: `"${NAME}/${INFO}"`,
        CODE_SIGN_ENTITLEMENTS: `"${NAME}/${ENTITLEMENTS}"`,
        CODE_SIGN_STYLE: 'Automatic',
        CURRENT_PROJECT_VERSION: `"${config.ios?.buildNumber ?? '1'}"`,
        GENERATE_INFOPLIST_FILE: 'YES',
        MARKETING_VERSION: `"${config.version ?? '1.0.0'}"`,
        PRODUCT_BUNDLE_IDENTIFIER: `"${bundleId}"`,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"',
        IPHONEOS_DEPLOYMENT_TARGET: '15.1',
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        ...(team ? { DEVELOPMENT_TEAM: team } : {}),
      });
    }
    if (team) project.addTargetAttribute('DevelopmentTeam', team, project.pbxTargetByName(NAME));
    return config;
  });

/** The app reads and writes the same app group (expo-share-intent sets it too; kept if already there). */
const withAppGroup = (config) =>
  withEntitlementsPlist(config, (config) => {
    const groups = new Set(config.modResults['com.apple.security.application-groups'] ?? []);
    groups.add(APP_GROUP);
    config.modResults['com.apple.security.application-groups'] = [...groups];
    return config;
  });

module.exports = function withFilKeyboard(config) {
  return withKeyboardTarget(withAppGroup(config));
};
