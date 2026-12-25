# ClientConfigurationApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**clientConfigurationControllerGetClientConfiguration**](#clientconfigurationcontrollergetclientconfiguration) | **GET** /v1/client-configuration | Give the switches and the minimum versions|

# **clientConfigurationControllerGetClientConfiguration**
> ClientConfiguration clientConfigurationControllerGetClientConfiguration()

Public, with nothing personal. An app keeps the last answer, and without one it offers neither sign-in nor events that repeat.

### Example

```typescript
import {
    ClientConfigurationApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new ClientConfigurationApi(configuration);

let timeCalendarClient: string; //The app and its platform. An unknown one is offered nothing. (optional) (default to undefined)

const { status, data } = await apiInstance.clientConfigurationControllerGetClientConfiguration(
    timeCalendarClient
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **timeCalendarClient** | [**string**] | The app and its platform. An unknown one is offered nothing. | (optional) defaults to undefined|


### Return type

**ClientConfiguration**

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

