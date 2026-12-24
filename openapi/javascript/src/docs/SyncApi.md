# SyncApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**syncControllerSync**](#synccontrollersync) | **POST** /v1/sync | Send changes and receive what is new|

# **syncControllerSync**
> SyncAnswer syncControllerSync(syncRequest)

Without changes and from position 0, a plain download. A repeated request gets the same result.

### Example

```typescript
import {
    SyncApi,
    Configuration,
    SyncRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new SyncApi(configuration);

let syncRequest: SyncRequest; //
let timeCalendarClient: string; //The app and its version. Below the minimum version, the answer is `UPDATE_REQUIRED`. (optional) (default to undefined)

const { status, data } = await apiInstance.syncControllerSync(
    syncRequest,
    timeCalendarClient
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **syncRequest** | **SyncRequest**|  | |
| **timeCalendarClient** | [**string**] | The app and its version. Below the minimum version, the answer is &#x60;UPDATE_REQUIRED&#x60;. | (optional) defaults to undefined|


### Return type

**SyncAnswer**

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |
|**400** | &#x60;INVALID_REQUEST&#x60; |  -  |
|**401** | &#x60;UNAUTHENTICATED&#x60; |  -  |
|**404** | &#x60;ACCOUNT_NOT_STARTED&#x60; |  -  |
|**409** | &#x60;OTHER_ACCOUNT&#x60; |  -  |
|**410** | &#x60;ACCOUNT_DELETED&#x60; |  -  |
|**413** | &#x60;TOO_LARGE&#x60; |  -  |
|**426** | &#x60;UPDATE_REQUIRED&#x60; |  -  |
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;SYNC_PAUSED&#x60;, &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

