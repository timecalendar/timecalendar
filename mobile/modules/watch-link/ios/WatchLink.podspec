Pod::Spec.new do |s|
  s.name = 'WatchLink'
  s.version = '1.0.0'
  s.summary = 'Gives a document to the watch app'
  s.description = 'Sends one text to the paired watch through WatchConnectivity. Silent without a watch app.'
  s.author = 'TimeCalendar'
  s.homepage = 'https://github.com/timecalendar/timecalendar'
  s.platforms = { :ios => '16.4' }
  s.source = { git: 'https://github.com/timecalendar/timecalendar.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
