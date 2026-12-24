# CalendarLogsApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**calendarLogControllerGetCalendarLogs**](#calendarlogcontrollergetcalendarlogs) | **POST** /calendar-logs/search | Get calendar logs for given tokens|
|[**calendarLogV1ControllerSearchCalendarLogs**](#calendarlogv1controllersearchcalendarlogs) | **POST** /v1/calendar-logs/search | Search calendar logs for given tokens, newest first|

# **calendarLogControllerGetCalendarLogs**
> Array<CalendarLogGet> calendarLogControllerGetCalendarLogs(getCalendarLogsDto)


### Example

```typescript
import {
    CalendarLogsApi,
    Configuration,
    GetCalendarLogsDto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarLogsApi(configuration);

let getCalendarLogsDto: GetCalendarLogsDto; //

const { status, data } = await apiInstance.calendarLogControllerGetCalendarLogs(
    getCalendarLogsDto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **getCalendarLogsDto** | **GetCalendarLogsDto**|  | |


### Return type

**Array<CalendarLogGet>**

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

# **calendarLogV1ControllerSearchCalendarLogs**
> CalendarLogSearchV1Response calendarLogV1ControllerSearchCalendarLogs(searchCalendarLogsV1Dto)


### Example

```typescript
import {
    CalendarLogsApi,
    Configuration,
    SearchCalendarLogsV1Dto
} from './api';

const configuration = new Configuration();
const apiInstance = new CalendarLogsApi(configuration);

let searchCalendarLogsV1Dto: SearchCalendarLogsV1Dto; //

const { status, data } = await apiInstance.calendarLogV1ControllerSearchCalendarLogs(
    searchCalendarLogsV1Dto
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **searchCalendarLogsV1Dto** | **SearchCalendarLogsV1Dto**|  | |


### Return type

**CalendarLogSearchV1Response**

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

