# CalendarsApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**calendarControllerFindCalendarByToken**](#calendarcontrollerfindcalendarbytoken) | **GET** /calendars/by-token/{token} | Find a calendar by its token|
|[**calendarSyncControllerCreateCalendar**](#calendarsynccontrollercreatecalendar) | **POST** /calendars | Create a calendar|
|[**calendarSyncControllerSyncCalendars**](#calendarsynccontrollersynccalendars) | **POST** /calendars/sync | Sync calendars|
|[**calendarV1ControllerDeleteCalendar**](#calendarv1controllerdeletecalendar) | **POST** /v1/calendars/delete | Delete a calendar|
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

# **calendarV1ControllerDeleteCalendar**
> calendarV1ControllerDeleteCalendar(deleteCalendarDto)

Idempotently hard-deletes a calendar and all of its stored content, subjects, change logs, and notification subscription links. Takes the token in the request body so secret tokens are not written to URL access logs.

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
|**204** | Calendar deleted (or already absent) |  -  |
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

