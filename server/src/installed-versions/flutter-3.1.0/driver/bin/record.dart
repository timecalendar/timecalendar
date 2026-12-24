import 'dart:io';

import 'package:built_collection/built_collection.dart';
import 'package:dio/dio.dart';
import 'package:timecalendar_api/timecalendar_api.dart';

/// Sends each request the Flutter app can send, with the app's own client, to
/// the recorder of the server. See server/README.md.
///
/// The ids and tokens are those of the invented data of the server
/// (`server/src/installed-versions/world.ts`).
const schoolId = '11111111-1111-4111-8111-111111111111';
const calendarId = '22222222-2222-4222-8222-222222222222';
const token = 'invented-token-of-a-school';
const tokenWithoutSchool = 'invented-token-without-school';

final recorder =
    Platform.environment['RECORDER_URL'] ?? 'http://localhost:4010';
final client = TimecalendarApi(dio: Dio(BaseOptions(baseUrl: recorder)));

/// The next request goes to `<name>.json`, on fresh data. The client throws
/// when it cannot read the answer.
Future<void> record(String name, Future<Object?> Function() use) async {
  await Dio().post<void>('$recorder/__record/$name');
  await use();
  stdout.writeln(name);
}

Future<void> main() async {
  final calendars = client.getCalendarsApi();
  final tokens = [token, tokenWithoutSchool];

  await record('list-schools', () => client.getSchoolsApi().findSchools());

  // lib/modules/import_ical/hooks/use_import_ical_controller.dart
  await record(
    'create-calendar',
    () => calendars.createCalendar(
      createCalendarDto: CreateCalendarDto(
        (calendar) => calendar
          ..schoolId = schoolId
          ..schoolName = null
          ..name = 'Licence Pluie'
          ..url = 'https://nuages.example.org/ical/pluie.ics',
      ),
    ),
  );
  await record(
    'create-calendar-of-another-school',
    () => calendars.createCalendar(
      createCalendarDto: CreateCalendarDto(
        (calendar) => calendar
          ..schoolId = null
          ..schoolName = 'Ecole du Vent'
          ..name = 'Atelier du matin'
          ..url = 'https://vent.example.org/ical/matin.ics',
      ),
    ),
  );

  await record(
    'find-calendar',
    () => calendars.findCalendarByToken(token: token),
  );
  await record(
    'find-calendar-of-another-school',
    () => calendars.findCalendarByToken(token: tokenWithoutSchool),
  );
  await record(
    'sync-calendars',
    () => calendars.syncCalendars(
      syncCalendarsDto: SyncCalendarsDto(
        (dto) => dto..tokens = ListBuilder(tokens),
      ),
    ),
  );
  await record(
    'search-activity',
    () => client.getCalendarLogsApi().getCalendarLogs(
          getCalendarLogsDto: GetCalendarLogsDto(
            (dto) => dto..tokens = ListBuilder(tokens),
          ),
        ),
  );

  // lib/modules/suggestion/screens/suggestion_screen.dart
  SendMessageDtoBuilder message(SendMessageDtoBuilder dto) => dto
    ..email = 'someone@example.com'
    ..message = 'Bonjour'
    ..deviceInfo = 'Invented phone (Android 14)';
  await record(
    'send-message',
    () => client.getContactApi().sendMessage(
          sendMessageDto: SendMessageDto(
            (dto) => message(dto).calendarIds.replace([calendarId]),
          ),
        ),
  );
  await record(
    'send-message-after-a-failed-import',
    () => client.getContactApi().sendMessage(
      sendMessageDto: SendMessageDto((dto) {
        message(dto).calendarIds.replace(<String>[]);
        dto
          ..calendarUrl = 'https://nuages.example.org/ical/orage.ics'
          ..gradeName = 'Licence Orage'
          ..schoolName = null
          ..schoolId = schoolId;
      }),
    ),
  );

  await Dio().post<void>('$recorder/__done');
}
