# NotificationSubscriptionApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**notificationSubscriptionControllerCreateOrUpdateSubscription**](#notificationsubscriptioncontrollercreateorupdatesubscription) | **PUT** /notification-subscription | Create or update notification subscription|
|[**notificationSubscriptionControllerUnsubscribe**](#notificationsubscriptioncontrollerunsubscribe) | **POST** /notification-subscription/unsubscribe | Delete notification subscription and FCM token|

# **notificationSubscriptionControllerCreateOrUpdateSubscription**
> notificationSubscriptionControllerCreateOrUpdateSubscription(notificationSubscriptionCreate)


### Example

```typescript
import {
    NotificationSubscriptionApi,
    Configuration,
    NotificationSubscriptionCreate
} from './api';

const configuration = new Configuration();
const apiInstance = new NotificationSubscriptionApi(configuration);

let notificationSubscriptionCreate: NotificationSubscriptionCreate; //

const { status, data } = await apiInstance.notificationSubscriptionControllerCreateOrUpdateSubscription(
    notificationSubscriptionCreate
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **notificationSubscriptionCreate** | **NotificationSubscriptionCreate**|  | |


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
|**204** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **notificationSubscriptionControllerUnsubscribe**
> notificationSubscriptionControllerUnsubscribe(notificationSubscriptionUnsubscribe)

Idempotently removes the device\'s FCM channel and notification subscription. Takes the FCM token in the request body so tokens are not written to URL access logs.

### Example

```typescript
import {
    NotificationSubscriptionApi,
    Configuration,
    NotificationSubscriptionUnsubscribe
} from './api';

const configuration = new Configuration();
const apiInstance = new NotificationSubscriptionApi(configuration);

let notificationSubscriptionUnsubscribe: NotificationSubscriptionUnsubscribe; //

const { status, data } = await apiInstance.notificationSubscriptionControllerUnsubscribe(
    notificationSubscriptionUnsubscribe
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **notificationSubscriptionUnsubscribe** | **NotificationSubscriptionUnsubscribe**|  | |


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
|**204** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

