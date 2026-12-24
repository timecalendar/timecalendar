# AccountsApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**accountControllerGetAccount**](#accountcontrollergetaccount) | **GET** /v1/account | Say whether the person signed in has an account|
|[**accountControllerStartAccount**](#accountcontrollerstartaccount) | **POST** /v1/account | Start the account of the person signed in|
|[**accountDeletionControllerDeleteAccount**](#accountdeletioncontrollerdeleteaccount) | **DELETE** /v1/account | Delete the account of the person signed in|
|[**accountSessionsControllerSignOutOthers**](#accountsessionscontrollersignoutothers) | **POST** /v1/account/sign-out-others | End every other session of the person signed in|
|[**calendarMatchesControllerMatchCalendars**](#calendarmatchescontrollermatchcalendars) | **POST** /v1/account/calendar-matches | Find which calendars of a device are already in the account|
|[**closedAccountControllerWasAccountDeleted**](#closedaccountcontrollerwasaccountdeleted) | **GET** /v1/closed-accounts/{id} | Say whether an account was deleted|

# **accountControllerGetAccount**
> AccountState accountControllerGetAccount()

Also answers during a pause and for a blocked account: deleting needs this id, and always works.

### Example

```typescript
import {
    AccountsApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

const { status, data } = await apiInstance.accountControllerGetAccount();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**AccountState**

### Authorization

[bearer](../README.md#bearer)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |
|**401** | &#x60;UNAUTHENTICATED&#x60; |  -  |
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **accountControllerStartAccount**
> AccountState accountControllerStartAccount(startAccountRequest)

Called only when the student confirms. Repeating it gives the same account.

### Example

```typescript
import {
    AccountsApi,
    Configuration,
    StartAccountRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

let startAccountRequest: StartAccountRequest; //

const { status, data } = await apiInstance.accountControllerStartAccount(
    startAccountRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **startAccountRequest** | **StartAccountRequest**|  | |


### Return type

**AccountState**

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
|**409** | &#x60;OTHER_ACCOUNT&#x60; |  -  |
|**410** | &#x60;ACCOUNT_DELETED&#x60; |  -  |
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;SYNC_PAUSED&#x60;, &#x60;NEW_ACCOUNTS_PAUSED&#x60;, &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **accountDeletionControllerDeleteAccount**
> DeleteAccountAnswer accountDeletionControllerDeleteAccount(deleteAccountRequest)

It works while sync is paused.

### Example

```typescript
import {
    AccountsApi,
    Configuration,
    DeleteAccountRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

let deleteAccountRequest: DeleteAccountRequest; //

const { status, data } = await apiInstance.accountDeletionControllerDeleteAccount(
    deleteAccountRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **deleteAccountRequest** | **DeleteAccountRequest**|  | |


### Return type

**DeleteAccountAnswer**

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
|**409** | &#x60;OTHER_ACCOUNT&#x60;, &#x60;OTHER_PERSON&#x60; |  -  |
|**410** | &#x60;ACCOUNT_DELETED&#x60; |  -  |
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **accountSessionsControllerSignOutOthers**
> SignOutOthersAnswer accountSessionsControllerSignOutOthers(signOutOthersRequest)

The other phones and browsers stop within 5 minutes. It works while sync is paused.

### Example

```typescript
import {
    AccountsApi,
    Configuration,
    SignOutOthersRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

let signOutOthersRequest: SignOutOthersRequest; //

const { status, data } = await apiInstance.accountSessionsControllerSignOutOthers(
    signOutOthersRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **signOutOthersRequest** | **SignOutOthersRequest**|  | |


### Return type

**SignOutOthersAnswer**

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
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **calendarMatchesControllerMatchCalendars**
> CalendarMatchesAnswer calendarMatchesControllerMatchCalendars(calendarMatchesRequest)

Asked before joining. It stores nothing.

### Example

```typescript
import {
    AccountsApi,
    Configuration,
    CalendarMatchesRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

let calendarMatchesRequest: CalendarMatchesRequest; //

const { status, data } = await apiInstance.calendarMatchesControllerMatchCalendars(
    calendarMatchesRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **calendarMatchesRequest** | **CalendarMatchesRequest**|  | |


### Return type

**CalendarMatchesAnswer**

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

# **closedAccountControllerWasAccountDeleted**
> ClosedAccountAnswer closedAccountControllerWasAccountDeleted()

Public. A device asks it when its session was refused, to say the right sentence.

### Example

```typescript
import {
    AccountsApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new AccountsApi(configuration);

let id: string; // (default to undefined)

const { status, data } = await apiInstance.closedAccountControllerWasAccountDeleted(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] |  | defaults to undefined|


### Return type

**ClosedAccountAnswer**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** |  |  -  |
|**400** | &#x60;INVALID_REQUEST&#x60; |  -  |
|**429** | &#x60;TOO_MANY_REQUESTS&#x60; |  * Retry-After - Seconds to wait. <br>  |
|**503** | &#x60;NOT_OFFERED&#x60; |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

