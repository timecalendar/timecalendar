# CalendarsApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**calendarControllerFindCalendarByToken**](#calendarcontrollerfindcalendarbytoken) | **GET** /calendars/by-token/{token} | Find a calendar by its token|
|[**calendarSyncControllerCreateCalendar**](#calendarsynccontrollercreatecalendar) | **POST** /calendars | Create a calendar|
|[**calendarSyncControllerSyncCalendars**](#calendarsynccontrollersynccalendars) | **POST** /calendars/sync | Sync calendars|
|[**calendarSyncV1ControllerSyncCalendarsWithStatuses**](#calendarsyncv1controllersynccalendarswithstatuses) | **POST** /v1/calendars/sync | Sync calendars, with a status for each token|
|[**calendarV1ControllerDeleteCalendar**](#calendarv1controllerdeletecalendar) | **POST** /v1/calendars/delete | Accept that a device removed a calendar|
|[**calendarV1ControllerRenameCalendar**](#calendarv1controllerrenamecalendar) | **PATCH** /v1/calendars/{token} | Rename a calendar|

# **calendarControllerFindCalendarByToken**
> CalendarForPublic calendarControllerFindCalendarByToken()


### Example

```typescript
import {
    CalendarsApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let token: string; //The calendar token (default to undefined)

const { status, data } = await apiInstance.calendarControllerFindCalendarByToken(
    token
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **token** | [**string**] | The calendar token | defaults to undefined|


### Return type

**CalendarForPublic**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarSyncControllerCreateCalendar**
> CreateCalendarRepDto calendarSyncControllerCreateCalendar(createCalendarDto)


### Example

```typescript
import {
    CalendarsApi,
    Configuration,
    CreateCalendarDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let createCalendarDto: CreateCalendarDto; //

const { status, data } = await apiInstance.calendarSyncControllerCreateCalendar(
    createCalendarDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **createCalendarDto** | **CreateCalendarDto**|  | |


### Return type

**CreateCalendarRepDto**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**201** |  |  -  |
|**400** | The link gave no calendar. Nothing is saved. |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarSyncControllerSyncCalendars**
> Array<CalendarWithContent> calendarSyncControllerSyncCalendars(syncCalendarsDto)


### Example

```typescript
import {
    CalendarsApi,
    Configuration,
    SyncCalendarsDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let syncCalendarsDto: SyncCalendarsDto; //

const { status, data } = await apiInstance.calendarSyncControllerSyncCalendars(
    syncCalendarsDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **syncCalendarsDto** | **SyncCalendarsDto**|  | |


### Return type

**Array<CalendarWithContent>**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**201** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarSyncV1ControllerSyncCalendarsWithStatuses**
> SyncCalendarsV1Response calendarSyncV1ControllerSyncCalendarsWithStatuses(syncCalendarsDto)

`found` means that the server has this calendar. Its classes are the last ones the server saved, even when the school does not answer or the refresh of this calendar fails for another reason. A calendar whose classes were never saved is `found` and is left out of `calendars`. `not_found` means only that the server has no calendar for this token. A fault that stops the whole answer is an error of the request, never a status.

### Example

```typescript
import {
    CalendarsApi,
    Configuration,
    SyncCalendarsDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let syncCalendarsDto: SyncCalendarsDto; //

const { status, data } = await apiInstance.calendarSyncV1ControllerSyncCalendarsWithStatuses(
    syncCalendarsDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **syncCalendarsDto** | **SyncCalendarsDto**|  | |


### Return type

**SyncCalendarsV1Response**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarV1ControllerDeleteCalendar**
> calendarV1ControllerDeleteCalendar(deleteCalendarDto)

Changes nothing on the server: other devices may hold the same calendar, and the server cannot know them. A calendar nobody opens is deleted after a year. The route stays because installed apps keep their request until it is accepted. The answer never says whether the token exists.

### Example

```typescript
import {
    CalendarsApi,
    Configuration,
    DeleteCalendarDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let deleteCalendarDto: DeleteCalendarDto; //

const { status, data } = await apiInstance.calendarV1ControllerDeleteCalendar(
    deleteCalendarDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **deleteCalendarDto** | **DeleteCalendarDto**|  | |


### Return type

void (empty response body)

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | Request accepted, known token or not |  -  |
|**400** | The token is missing or not a non-empty string |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarV1ControllerRenameCalendar**
> CalendarForPublic calendarV1ControllerRenameCalendar(updateCalendarDto)

Possession of the calendar token is the only authorization: there is no owner, the rename is visible to every holder of that token, and the last write wins.

### Example

```typescript
import {
    CalendarsApi,
    Configuration,
    UpdateCalendarDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarsApi(configuration);

let token: string; //The calendar token (default to undefined)
let updateCalendarDto: UpdateCalendarDto; //

const { status, data } = await apiInstance.calendarV1ControllerRenameCalendar(
    token,
    updateCalendarDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **updateCalendarDto** | **UpdateCalendarDto**|  | |
| **token** | [**string**] | The calendar token | defaults to undefined|


### Return type

**CalendarForPublic**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |
|**400** | The name is missing, not a string, or too long once trimmed |  -  |
|**404** | No calendar matches this token |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

