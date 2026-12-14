Pod::Spec.new do |s|
  s.name           = 'OutingGuard'
  s.version        = '1.0.0'
  s.summary        = 'Surveillance d\'une sortie écran éteint, et alerte si iOS ferme l\'app'
  s.license        = 'UNLICENSED'
  s.author         = 'Tracker Météo'
  s.homepage       = 'https://github.com/BenYamineMze/tracker-meteo'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
