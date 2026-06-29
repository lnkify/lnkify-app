import { gql } from "@apollo/client";

/* Hand-written documents for the dashboard. Mirrors the live server SDL. */

/* ─── Auth ──────────────────────────────────────────────────────────── */
export const LOGIN = gql`
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      token
      user { id name email }
    }
  }
`;

export const SIGNUP = gql`
  mutation Signup($name: String!, $email: String!, $password: String!) {
    signup(name: $name, email: $email, password: $password) {
      token
      user { id name email }
    }
  }
`;

export const GET_USER_INFO = gql`
  query GetUserInfo {
    getUserInfo { id name email createdAt }
  }
`;

export const RESET_PASSWORD = gql`
  mutation ResetPassword($oldPassword: String!, $newPassword: String!) {
    resetPassword(oldPassword: $oldPassword, newPassword: $newPassword) {
      token
    }
  }
`;

export const DELETE_ACCOUNT = gql`
  mutation DeleteAccount {
    deleteAccount
  }
`;

/* ─── Links ─────────────────────────────────────────────────────────── */
export const GET_LNKIFY_CONNECTION = gql`
  query LnkifyConnection($skip: Int, $take: Int, $search: String) {
    lnkifyConnection(skip: $skip, take: $take, search: $search) {
      totalCount
      items {
        id
        lnkify
        target
        title
        hitCount
        enableTracking
        createdAt
        domain { hostname }
      }
    }
  }
`;

export const GET_LNKIFY_ANALYTICS = gql`
  query LnkifyAnalytics {
    lnkifyAnalytics {
      totalLinks
      trackedLinks
      totalClicks
      topLinks { id lnkify hostname hitCount }
    }
  }
`;

export const CREATE_LNKIFY = gql`
  mutation CreateLnkify($target: String!, $lnkify: String, $title: String, $enableTracking: Boolean, $domainId: String, $rules: [LinkRuleInput!]) {
    createLnkify(target: $target, lnkify: $lnkify, title: $title, enableTracking: $enableTracking, domainId: $domainId, rules: $rules)
  }
`;

export const GET_LNKIFY_DETAIL = gql`
  query GetLnkifyDetail($id: ID!) {
    getLnkifyInfo(id: $id) {
      id
      lnkify
      target
      title
      hitCount
      enableTracking
      createdAt
      domainId
      domain { id hostname }
      rules { type value target }
      byCountryGraph { country { name code } count }
      byChannel { channel count }
      hits { id createdAt browser { name } os { name } }
    }
  }
`;

export const DELETE_LNKIFIES = gql`
  mutation DeleteLnkifies($ids: [ID!]!) {
    deleteLnkifies(ids: $ids) { index id ok error }
  }
`;

export const UPDATE_LNKIFIES = gql`
  mutation UpdateLnkifies($inputs: [UpdateLnkifyInput!]!) {
    updateLnkifies(inputs: $inputs) { index ok error lnkify { id target title enableTracking } }
  }
`;

export const GET_LNKIFY_QR = gql`
  query GetLnkifyQr($id: ID!) {
    getLnkifyInfo(id: $id) {
      id
      lnkify
      svg: qrCode(format: "data", size: 512)
      png: qrCode(format: "png", size: 512)
    }
  }
`;

/* ─── Subscription / billing ────────────────────────────────────────── */
export const ME_SUB = gql`
  query MeSub {
    meSub { id plan status currentPeriodEnd cancelAtPeriodEnd }
  }
`;

export const ME_USAGE = gql`
  query MeUsage {
    meUsage { allowance linksCreated refillLinks periodStart periodEnd }
  }
`;

export const PLANS = gql`
  query Plans {
    plans {
      plan
      interval
      priceId
      displayPrice
      displayPerMonth
      yearlyTotal
      links
      description
      features
    }
  }
`;

export const CREATE_CHECKOUT_SESSION = gql`
  mutation CreateCheckoutSession($priceId: String!) {
    createCheckoutSession(priceId: $priceId) { url }
  }
`;

export const CREATE_PORTAL_SESSION = gql`
  mutation CreatePortalSession {
    createPortalSession { url }
  }
`;

export const ME_AUTO_REFILL = gql`
  query MeAutoRefill {
    meAutoRefill { enabled thresholdPercent refillPackLinks maxMonthlySpend }
  }
`;

export const UPDATE_AUTO_REFILL = gql`
  mutation UpdateAutoRefill($input: UpdateAutoRefillInput!) {
    updateAutoRefill(input: $input) { enabled thresholdPercent refillPackLinks maxMonthlySpend }
  }
`;

/* ─── API keys ──────────────────────────────────────────────────────── */
export const GET_API_KEYS = gql`
  query GetApiKeys {
    getApiKeys { id label prefix last4 lastUsedAt expiresAt createdAt }
  }
`;

export const CREATE_API_KEY = gql`
  mutation CreateApiKey($label: String!, $expiresAt: String) {
    createApiKey(label: $label, expiresAt: $expiresAt) {
      secret
      apiKey { id label prefix last4 lastUsedAt expiresAt createdAt }
    }
  }
`;

export const REVOKE_API_KEY = gql`
  mutation RevokeApiKey($id: ID!) {
    revokeApiKey(id: $id)
  }
`;

/* ─── Domains ───────────────────────────────────────────────────────── */
export const GET_DOMAINS = gql`
  query GetDomains {
    domains { id hostname verified verifiedAt sslStatus txtToken createdAt }
  }
`;

export const ADD_DOMAIN = gql`
  mutation AddDomain($hostname: String!) {
    addDomain(hostname: $hostname) { id hostname verified sslStatus txtToken createdAt }
  }
`;

export const VERIFY_DOMAIN = gql`
  mutation VerifyDomain($id: ID!) {
    verifyDomain(id: $id) { id hostname verified verifiedAt sslStatus }
  }
`;

export const DELETE_DOMAIN = gql`
  mutation DeleteDomain($id: ID!) {
    deleteDomain(id: $id)
  }
`;

/* ─── Webhooks ──────────────────────────────────────────────────────── */
export const GET_WEBHOOKS = gql`
  query GetWebhooks {
    webhooks { id url events enabled createdAt }
  }
`;

export const GET_WEBHOOK_DELIVERIES = gql`
  query GetWebhookDeliveries($webhookId: ID!) {
    webhookDeliveries(webhookId: $webhookId) { id event status response attemptedAt }
  }
`;

export const CREATE_WEBHOOK = gql`
  mutation CreateWebhook($input: CreateWebhookInput!) {
    createWebhook(input: $input) { id url events enabled createdAt }
  }
`;

export const UPDATE_WEBHOOK = gql`
  mutation UpdateWebhook($id: ID!, $input: UpdateWebhookInput!) {
    updateWebhook(id: $id, input: $input) { id url events enabled }
  }
`;

export const DELETE_WEBHOOK = gql`
  mutation DeleteWebhook($id: ID!) {
    deleteWebhook(id: $id)
  }
`;

/* ─── Link-in-bio ───────────────────────────────────────────────────── */
export const GET_BIO_PAGES = gql`
  query GetBioPages {
    bioPages {
      id
      slug
      theme
      title
      createdAt
      links { id label url order }
    }
  }
`;

export const CREATE_BIO_PAGE = gql`
  mutation CreateBioPage($input: CreateBioPageInput!) {
    createBioPage(input: $input) { id slug theme title createdAt links { id label url order } }
  }
`;

export const ADD_BIO_LINK = gql`
  mutation AddBioLink($bioPageId: ID!, $input: AddBioLinkInput!) {
    addBioLink(bioPageId: $bioPageId, input: $input) { id label url order }
  }
`;

export const UPDATE_BIO_PAGE = gql`
  mutation UpdateBioPage($id: ID!, $input: UpdateBioPageInput!) {
    updateBioPage(id: $id, input: $input) { id slug theme title }
  }
`;

export const DELETE_BIO_LINK = gql`
  mutation DeleteBioLink($id: ID!) {
    deleteBioLink(id: $id)
  }
`;

export const DELETE_BIO_PAGE = gql`
  mutation DeleteBioPage($id: ID!) {
    deleteBioPage(id: $id)
  }
`;

/* ─── Bulk ──────────────────────────────────────────────────────────── */
export const CREATE_LNKIFIES = gql`
  mutation CreateLnkifies($inputs: [CreateLnkifyInput!]!) {
    createLnkifies(inputs: $inputs) {
      index
      ok
      error
      lnkify { id lnkify target }
    }
  }
`;
