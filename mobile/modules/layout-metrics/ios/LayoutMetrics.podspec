Pod::Spec.new do |s|
  s.name           = 'LayoutMetrics'
  s.version        = '1.0.0'
  s.summary        = 'Native foldable and iPhone Duo layout metrics'
  s.description    = 'Reports native size classes, safe area, hinge posture, and reserved regions.'
  s.author         = 'TimeCalendar'
  s.homepage       = 'https://github.com/timecalendar/timecalendar'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: 'https://github.com/timecalendar/timecalendar.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
