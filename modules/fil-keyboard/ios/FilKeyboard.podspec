Pod::Spec.new do |s|
  s.name           = 'FilKeyboard'
  s.version        = '1.0.0'
  s.summary        = 'The app side of the Fil keyboard'
  s.description    = 'Hands the Fil keyboard extension its settings through the app group.'
  s.license        = 'UNLICENSED'
  s.author         = 'Fil'
  s.homepage       = 'https://example.invalid/fil'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
end
