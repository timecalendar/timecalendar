Pod::Spec.new do |s|
  s.name = 'BackgroundStart'
  s.version = '1.0.0'
  s.summary = 'Starts JavaScript for a message when the app has no window'
  s.description = 'Starts expo-updates and the React host for a background message, and records its steps in test builds.'
  s.author = 'TimeCalendar'
  s.homepage = 'https://github.com/timecalendar/timecalendar'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { git: 'https://github.com/timecalendar/timecalendar.git' }
  s.static_framework = true
  s.dependency 'Expo'
  s.dependency 'ExpoModulesCore'
  s.dependency 'EXUpdates'
  s.dependency 'React-RCTAppDelegate'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'

  # Adds the header paths of React Native to the settings above.
  install_modules_dependencies(s)
end
