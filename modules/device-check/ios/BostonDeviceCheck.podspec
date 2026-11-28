Pod::Spec.new do |s|
  s.name           = 'BostonDeviceCheck'
  s.version        = '1.0.0'
  s.summary        = 'DeviceCheck token for device bans'
  s.author         = ''
  s.homepage       = 'https://github.com/irinium/boston-home'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'DeviceCheck'
  s.source_files   = '**/*.swift'
end
