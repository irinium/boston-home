Pod::Spec.new do |s|
  s.name           = 'BostonTranslation'
  s.version        = '1.0.0'
  s.summary        = 'On-device language detection and translation of listing texts'
  s.author         = ''
  s.homepage       = 'https://github.com/irinium/boston-home'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'NaturalLanguage', 'SwiftUI'
  # Translation exists only on newer iOS; weak linking keeps the app starting on older versions.
  s.weak_frameworks = 'Translation'
  s.source_files   = '**/*.swift'
end
