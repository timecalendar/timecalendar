Pod::Spec.new do |s|
  s.name = 'ScheduleWidget'
  s.version = '1.0.0'
  s.summary = 'Home and lock screen schedule widget store'
  s.description = 'Shares the widget snapshot through the App Group and reloads WidgetKit timelines.'
  s.author = 'TimeCalendar'
  s.homepage = 'https://github.com/timecalendar/timecalendar'
  s.platforms = { :ios => '16.4' }
  s.source = { git: 'https://github.com/timecalendar/timecalendar.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WidgetKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  # Only the app-side module: the WidgetKit extension sources live in
  # ../widget-ios and are compiled by the extension target the config plugin adds.
  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
