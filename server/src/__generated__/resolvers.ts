import { GraphQLResolveInfo } from 'graphql';
import { Lnkify as PrismaLnkify, User as PrismaUser, ApiKey as PrismaApiKey, Domain as PrismaDomain, Hits as PrismaHits, Subscription as PrismaSubscription, Webhook as PrismaWebhook, WebhookDelivery as PrismaWebhookDelivery, BioPage as PrismaBioPage, BioLink as PrismaBioLink } from '@prisma/client';
import { Context } from '../context';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
};

export type AddBioLinkInput = {
  label?: InputMaybe<Scalars['String']['input']>;
  order?: InputMaybe<Scalars['Int']['input']>;
  url: Scalars['String']['input'];
};

export type ApiKey = {
  __typename?: 'ApiKey';
  createdAt: Scalars['String']['output'];
  expiresAt?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  label: Scalars['String']['output'];
  last4: Scalars['String']['output'];
  lastUsedAt?: Maybe<Scalars['String']['output']>;
  prefix: Scalars['String']['output'];
};

export type AuthPayload = {
  __typename?: 'AuthPayload';
  token: Scalars['String']['output'];
  user: User;
};

export type AutoRefillSetting = {
  __typename?: 'AutoRefillSetting';
  enabled: Scalars['Boolean']['output'];
  maxMonthlySpend: Scalars['Int']['output'];
  refillPackLinks: Scalars['Int']['output'];
  thresholdPercent: Scalars['Int']['output'];
};

export type BillingPlan = {
  __typename?: 'BillingPlan';
  description: Scalars['String']['output'];
  displayPerMonth: Scalars['String']['output'];
  displayPrice: Scalars['String']['output'];
  features: Array<Scalars['String']['output']>;
  interval: Scalars['String']['output'];
  links: Scalars['Int']['output'];
  plan: Plan;
  priceId?: Maybe<Scalars['String']['output']>;
  yearlyTotal?: Maybe<Scalars['String']['output']>;
};

export type BioLink = {
  __typename?: 'BioLink';
  id: Scalars['ID']['output'];
  label?: Maybe<Scalars['String']['output']>;
  order: Scalars['Int']['output'];
  url: Scalars['String']['output'];
};

export type BioPage = {
  __typename?: 'BioPage';
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  links: Array<BioLink>;
  slug: Scalars['String']['output'];
  theme?: Maybe<Scalars['String']['output']>;
  title?: Maybe<Scalars['String']['output']>;
};

export type BulkDeleteResult = {
  __typename?: 'BulkDeleteResult';
  error?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  index: Scalars['Int']['output'];
  ok: Scalars['Boolean']['output'];
};

export type BulkLnkifyResult = {
  __typename?: 'BulkLnkifyResult';
  error?: Maybe<Scalars['String']['output']>;
  index: Scalars['Int']['output'];
  lnkify?: Maybe<lnkify>;
  ok: Scalars['Boolean']['output'];
};

export type CheckoutSessionResult = {
  __typename?: 'CheckoutSessionResult';
  url: Scalars['String']['output'];
};

export type CreateBioPageInput = {
  slug: Scalars['String']['input'];
  theme?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type CreateLnkifyInput = {
  domainId?: InputMaybe<Scalars['String']['input']>;
  enableTracking?: InputMaybe<Scalars['Boolean']['input']>;
  lnkify?: InputMaybe<Scalars['String']['input']>;
  rules?: InputMaybe<Array<LinkRuleInput>>;
  target: Scalars['String']['input'];
  title?: InputMaybe<Scalars['String']['input']>;
};

export type CreateWebhookInput = {
  events: Array<Scalars['String']['input']>;
  url: Scalars['String']['input'];
};

export type CreatedApiKey = {
  __typename?: 'CreatedApiKey';
  apiKey: ApiKey;
  secret: Scalars['String']['output'];
};

export type Domain = {
  __typename?: 'Domain';
  createdAt: Scalars['String']['output'];
  hostname: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  sslStatus?: Maybe<Scalars['String']['output']>;
  txtToken: Scalars['String']['output'];
  verified: Scalars['Boolean']['output'];
  verifiedAt?: Maybe<Scalars['String']['output']>;
};

export type LinkRule = {
  __typename?: 'LinkRule';
  target: Scalars['String']['output'];
  type: Scalars['String']['output'];
  value: Scalars['String']['output'];
};

export type LinkRuleInput = {
  target: Scalars['String']['input'];
  type: Scalars['String']['input'];
  value: Scalars['String']['input'];
};

export type LnkifyAnalytics = {
  __typename?: 'LnkifyAnalytics';
  topLinks: Array<LnkifyTopItem>;
  totalClicks: Scalars['Int']['output'];
  totalLinks: Scalars['Int']['output'];
  trackedLinks: Scalars['Int']['output'];
};

export type LnkifyConnection = {
  __typename?: 'LnkifyConnection';
  items: Array<lnkify>;
  totalCount: Scalars['Int']['output'];
};

export type LnkifyTopItem = {
  __typename?: 'LnkifyTopItem';
  hitCount: Scalars['Int']['output'];
  hostname?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  lnkify: Scalars['String']['output'];
};

export type Mutation = {
  __typename?: 'Mutation';
  addBioLink: BioLink;
  addDomain: Domain;
  createApiKey: CreatedApiKey;
  createBioPage: BioPage;
  createCheckoutSession: CheckoutSessionResult;
  createLnkifies: Array<BulkLnkifyResult>;
  createLnkify: Scalars['String']['output'];
  createPortalSession: PortalSessionResult;
  createWebhook: Webhook;
  deleteAccount: Scalars['Boolean']['output'];
  deleteBioLink: Scalars['Boolean']['output'];
  deleteBioPage: Scalars['Boolean']['output'];
  deleteDomain: Scalars['Boolean']['output'];
  deleteLnkifies: Array<BulkDeleteResult>;
  deleteWebhook: Scalars['Boolean']['output'];
  login: AuthPayload;
  logout: Scalars['Boolean']['output'];
  resetPassword?: Maybe<AuthPayload>;
  revokeApiKey: Scalars['Boolean']['output'];
  signup: AuthPayload;
  updateAutoRefill: AutoRefillSetting;
  updateBioLink: BioLink;
  updateBioPage: BioPage;
  updateLnkifies: Array<BulkLnkifyResult>;
  updateWebhook: Webhook;
  verifyDomain: Domain;
};


export type MutationaddBioLinkArgs = {
  bioPageId: Scalars['ID']['input'];
  input: AddBioLinkInput;
};


export type MutationaddDomainArgs = {
  hostname: Scalars['String']['input'];
};


export type MutationcreateApiKeyArgs = {
  expiresAt?: InputMaybe<Scalars['String']['input']>;
  label: Scalars['String']['input'];
};


export type MutationcreateBioPageArgs = {
  input: CreateBioPageInput;
};


export type MutationcreateCheckoutSessionArgs = {
  priceId: Scalars['String']['input'];
};


export type MutationcreateLnkifiesArgs = {
  inputs: Array<CreateLnkifyInput>;
};


export type MutationcreateLnkifyArgs = {
  domainId?: InputMaybe<Scalars['String']['input']>;
  enableTracking?: InputMaybe<Scalars['Boolean']['input']>;
  lnkify?: InputMaybe<Scalars['String']['input']>;
  rules?: InputMaybe<Array<LinkRuleInput>>;
  target: Scalars['String']['input'];
  title?: InputMaybe<Scalars['String']['input']>;
};


export type MutationcreateWebhookArgs = {
  input: CreateWebhookInput;
};


export type MutationdeleteBioLinkArgs = {
  id: Scalars['ID']['input'];
};


export type MutationdeleteBioPageArgs = {
  id: Scalars['ID']['input'];
};


export type MutationdeleteDomainArgs = {
  id: Scalars['ID']['input'];
};


export type MutationdeleteLnkifiesArgs = {
  ids: Array<Scalars['ID']['input']>;
};


export type MutationdeleteWebhookArgs = {
  id: Scalars['ID']['input'];
};


export type MutationloginArgs = {
  email: Scalars['String']['input'];
  password: Scalars['String']['input'];
};


export type MutationresetPasswordArgs = {
  newPassword: Scalars['String']['input'];
  oldPassword: Scalars['String']['input'];
};


export type MutationrevokeApiKeyArgs = {
  id: Scalars['ID']['input'];
};


export type MutationsignupArgs = {
  email: Scalars['String']['input'];
  name: Scalars['String']['input'];
  password: Scalars['String']['input'];
};


export type MutationupdateAutoRefillArgs = {
  input: UpdateAutoRefillInput;
};


export type MutationupdateBioLinkArgs = {
  id: Scalars['ID']['input'];
  input: UpdateBioLinkInput;
};


export type MutationupdateBioPageArgs = {
  id: Scalars['ID']['input'];
  input: UpdateBioPageInput;
};


export type MutationupdateLnkifiesArgs = {
  inputs: Array<UpdateLnkifyInput>;
};


export type MutationupdateWebhookArgs = {
  id: Scalars['ID']['input'];
  input: UpdateWebhookInput;
};


export type MutationverifyDomainArgs = {
  id: Scalars['ID']['input'];
};

export enum Plan {
  FREE = 'FREE',
  PRO = 'PRO',
  STARTER = 'STARTER'
}

export type PortalSessionResult = {
  __typename?: 'PortalSessionResult';
  url: Scalars['String']['output'];
};

export type Query = {
  __typename?: 'Query';
  bioPage?: Maybe<BioPage>;
  bioPages: Array<BioPage>;
  domains: Array<Domain>;
  getApiKeys: Array<ApiKey>;
  getLnkifyInfo?: Maybe<lnkify>;
  /** @deprecated Use the targetUrl query instead */
  getTargetByLnkify?: Maybe<Scalars['String']['output']>;
  getUserInfo?: Maybe<User>;
  hit?: Maybe<hit>;
  /** Server-side aggregate analytics over all of the caller's links. */
  lnkifyAnalytics: LnkifyAnalytics;
  /** Server-side paginated + searchable list of the caller's links. */
  lnkifyConnection: LnkifyConnection;
  meAutoRefill?: Maybe<AutoRefillSetting>;
  meSub?: Maybe<Subscription>;
  meUsage?: Maybe<UsageMeter>;
  ping: Scalars['String']['output'];
  plans: Array<BillingPlan>;
  /** Resolve a slug to its destination. Pass `hostname` to resolve a link on a verified custom domain; omit it for the default apex. */
  targetUrl?: Maybe<Scalars['String']['output']>;
  webhookDeliveries: Array<WebhookDelivery>;
  webhooks: Array<Webhook>;
};


export type QuerybioPageArgs = {
  slug: Scalars['String']['input'];
};


export type QuerygetLnkifyInfoArgs = {
  id: Scalars['ID']['input'];
};


export type QuerygetTargetByLnkifyArgs = {
  hostname?: InputMaybe<Scalars['String']['input']>;
  lnkify: Scalars['String']['input'];
};


export type QueryhitArgs = {
  id: Scalars['ID']['input'];
};


export type QuerylnkifyConnectionArgs = {
  search?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  take?: InputMaybe<Scalars['Int']['input']>;
};


export type QuerytargetUrlArgs = {
  hostname?: InputMaybe<Scalars['String']['input']>;
  lnkify: Scalars['String']['input'];
};


export type QuerywebhookDeliveriesArgs = {
  webhookId: Scalars['ID']['input'];
};

export type Subscription = {
  __typename?: 'Subscription';
  anchorDay: Scalars['Int']['output'];
  cancelAtPeriodEnd: Scalars['Boolean']['output'];
  currentPeriodEnd?: Maybe<Scalars['String']['output']>;
  currentPeriodStart?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  plan: Plan;
  status: SubscriptionStatus;
};

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  CANCELED = 'CANCELED',
  INCOMPLETE = 'INCOMPLETE',
  INCOMPLETE_EXPIRED = 'INCOMPLETE_EXPIRED',
  PAST_DUE = 'PAST_DUE',
  PAUSED = 'PAUSED',
  TRIALING = 'TRIALING',
  UNPAID = 'UNPAID'
}

export type UpdateAutoRefillInput = {
  enabled: Scalars['Boolean']['input'];
  maxMonthlySpend?: InputMaybe<Scalars['Int']['input']>;
  refillPackLinks?: InputMaybe<Scalars['Int']['input']>;
  thresholdPercent?: InputMaybe<Scalars['Int']['input']>;
};

export type UpdateBioLinkInput = {
  label?: InputMaybe<Scalars['String']['input']>;
  order?: InputMaybe<Scalars['Int']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateBioPageInput = {
  theme?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateLnkifyInput = {
  enableTracking?: InputMaybe<Scalars['Boolean']['input']>;
  id: Scalars['ID']['input'];
  rules?: InputMaybe<Array<LinkRuleInput>>;
  target?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateWebhookInput = {
  enabled?: InputMaybe<Scalars['Boolean']['input']>;
  events?: InputMaybe<Array<Scalars['String']['input']>>;
  url?: InputMaybe<Scalars['String']['input']>;
};

export type UsageMeter = {
  __typename?: 'UsageMeter';
  allowance: Scalars['Int']['output'];
  linksCreated: Scalars['Int']['output'];
  periodEnd: Scalars['String']['output'];
  periodStart: Scalars['String']['output'];
  refillLinks: Scalars['Int']['output'];
};

export type User = {
  __typename?: 'User';
  createdAt: Scalars['String']['output'];
  email: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  /** Owned shortlinks, newest first. `take` is capped server-side; use `skip` to page. */
  lnkifies?: Maybe<Array<lnkify>>;
  name: Scalars['String']['output'];
  updatedAt: Scalars['String']['output'];
};


export type UserlnkifiesArgs = {
  skip?: InputMaybe<Scalars['Int']['input']>;
  take?: InputMaybe<Scalars['Int']['input']>;
};

export type Webhook = {
  __typename?: 'Webhook';
  createdAt: Scalars['String']['output'];
  enabled: Scalars['Boolean']['output'];
  events: Array<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  url: Scalars['String']['output'];
};

export type WebhookDelivery = {
  __typename?: 'WebhookDelivery';
  createdAt: Scalars['String']['output'];
  event: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  response?: Maybe<Scalars['String']['output']>;
  status: Scalars['Int']['output'];
};

export type browser = {
  __typename?: 'browser';
  name?: Maybe<Scalars['String']['output']>;
  version?: Maybe<Scalars['String']['output']>;
};

export type byChannelItem = {
  __typename?: 'byChannelItem';
  channel?: Maybe<Scalars['String']['output']>;
  count: Scalars['Int']['output'];
};

export type byCountryGraphItem = {
  __typename?: 'byCountryGraphItem';
  count: Scalars['Int']['output'];
  country?: Maybe<country>;
};

export type continent = {
  __typename?: 'continent';
  code?: Maybe<Scalars['String']['output']>;
  name?: Maybe<Scalars['String']['output']>;
};

export type country = {
  __typename?: 'country';
  code?: Maybe<Scalars['String']['output']>;
  name?: Maybe<Scalars['String']['output']>;
};

export type hit = {
  __typename?: 'hit';
  bioLinkId?: Maybe<Scalars['String']['output']>;
  browser?: Maybe<browser>;
  channel?: Maybe<Scalars['String']['output']>;
  createdAt?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  ip?: Maybe<Scalars['String']['output']>;
  isp?: Maybe<Scalars['String']['output']>;
  lnkify?: Maybe<lnkify>;
  location?: Maybe<location>;
  matchedRuleId?: Maybe<Scalars['String']['output']>;
  os?: Maybe<os>;
  timezone?: Maybe<timezone>;
  type?: Maybe<Scalars['String']['output']>;
  updatedAt?: Maybe<Scalars['String']['output']>;
};

export type lnkify = {
  __typename?: 'lnkify';
  byChannel?: Maybe<Array<Maybe<byChannelItem>>>;
  byCountryGraph?: Maybe<Array<Maybe<byCountryGraphItem>>>;
  createdAt: Scalars['String']['output'];
  domain?: Maybe<Domain>;
  enableTracking: Scalars['Boolean']['output'];
  hitCount: Scalars['Int']['output'];
  hits?: Maybe<Array<Maybe<hit>>>;
  id: Scalars['ID']['output'];
  lnkify: Scalars['String']['output'];
  qrCode?: Maybe<Scalars['String']['output']>;
  rules?: Maybe<Array<LinkRule>>;
  target: Scalars['String']['output'];
  title?: Maybe<Scalars['String']['output']>;
  updatedAt: Scalars['String']['output'];
  user?: Maybe<User>;
};


export type lnkifyhitsArgs = {
  skip?: InputMaybe<Scalars['Int']['input']>;
  take?: InputMaybe<Scalars['Int']['input']>;
};


export type lnkifyqrCodeArgs = {
  ecc?: InputMaybe<Scalars['String']['input']>;
  format?: InputMaybe<Scalars['String']['input']>;
  size?: InputMaybe<Scalars['Int']['input']>;
};

export type location = {
  __typename?: 'location';
  city?: Maybe<Scalars['String']['output']>;
  continent?: Maybe<continent>;
  country?: Maybe<country>;
  name?: Maybe<Scalars['String']['output']>;
  postal?: Maybe<Scalars['String']['output']>;
};

export type os = {
  __typename?: 'os';
  name?: Maybe<Scalars['String']['output']>;
  version?: Maybe<Scalars['String']['output']>;
};

export type timezone = {
  __typename?: 'timezone';
  abbreviation?: Maybe<Scalars['String']['output']>;
  id?: Maybe<Scalars['String']['output']>;
  name?: Maybe<Scalars['String']['output']>;
  offset?: Maybe<Scalars['Int']['output']>;
};

export type WithIndex<TObject> = TObject & Record<string, any>;
export type ResolversObject<TObject> = WithIndex<TObject>;

export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;





/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = ResolversObject<{
  AddBioLinkInput: AddBioLinkInput;
  ApiKey: ResolverTypeWrapper<PrismaApiKey>;
  AuthPayload: ResolverTypeWrapper<Omit<AuthPayload, 'user'> & { user: ResolversTypes['User'] }>;
  AutoRefillSetting: ResolverTypeWrapper<AutoRefillSetting>;
  BillingPlan: ResolverTypeWrapper<BillingPlan>;
  BioLink: ResolverTypeWrapper<PrismaBioLink>;
  BioPage: ResolverTypeWrapper<PrismaBioPage>;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  BulkDeleteResult: ResolverTypeWrapper<BulkDeleteResult>;
  BulkLnkifyResult: ResolverTypeWrapper<Omit<BulkLnkifyResult, 'lnkify'> & { lnkify?: Maybe<ResolversTypes['lnkify']> }>;
  CheckoutSessionResult: ResolverTypeWrapper<CheckoutSessionResult>;
  CreateBioPageInput: CreateBioPageInput;
  CreateLnkifyInput: CreateLnkifyInput;
  CreateWebhookInput: CreateWebhookInput;
  CreatedApiKey: ResolverTypeWrapper<Omit<CreatedApiKey, 'apiKey'> & { apiKey: ResolversTypes['ApiKey'] }>;
  Domain: ResolverTypeWrapper<PrismaDomain>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  LinkRule: ResolverTypeWrapper<LinkRule>;
  LinkRuleInput: LinkRuleInput;
  LnkifyAnalytics: ResolverTypeWrapper<LnkifyAnalytics>;
  LnkifyConnection: ResolverTypeWrapper<Omit<LnkifyConnection, 'items'> & { items: Array<ResolversTypes['lnkify']> }>;
  LnkifyTopItem: ResolverTypeWrapper<LnkifyTopItem>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  Plan: Plan;
  PortalSessionResult: ResolverTypeWrapper<PortalSessionResult>;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  Subscription: ResolverTypeWrapper<PrismaSubscription>;
  SubscriptionStatus: SubscriptionStatus;
  UpdateAutoRefillInput: UpdateAutoRefillInput;
  UpdateBioLinkInput: UpdateBioLinkInput;
  UpdateBioPageInput: UpdateBioPageInput;
  UpdateLnkifyInput: UpdateLnkifyInput;
  UpdateWebhookInput: UpdateWebhookInput;
  UsageMeter: ResolverTypeWrapper<UsageMeter>;
  User: ResolverTypeWrapper<PrismaUser>;
  Webhook: ResolverTypeWrapper<PrismaWebhook>;
  WebhookDelivery: ResolverTypeWrapper<PrismaWebhookDelivery>;
  browser: ResolverTypeWrapper<browser>;
  byChannelItem: ResolverTypeWrapper<byChannelItem>;
  byCountryGraphItem: ResolverTypeWrapper<byCountryGraphItem>;
  continent: ResolverTypeWrapper<continent>;
  country: ResolverTypeWrapper<country>;
  hit: ResolverTypeWrapper<PrismaHits>;
  lnkify: ResolverTypeWrapper<PrismaLnkify>;
  location: ResolverTypeWrapper<location>;
  os: ResolverTypeWrapper<os>;
  timezone: ResolverTypeWrapper<timezone>;
}>;

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = ResolversObject<{
  AddBioLinkInput: AddBioLinkInput;
  ApiKey: PrismaApiKey;
  AuthPayload: Omit<AuthPayload, 'user'> & { user: ResolversParentTypes['User'] };
  AutoRefillSetting: AutoRefillSetting;
  BillingPlan: BillingPlan;
  BioLink: PrismaBioLink;
  BioPage: PrismaBioPage;
  Boolean: Scalars['Boolean']['output'];
  BulkDeleteResult: BulkDeleteResult;
  BulkLnkifyResult: Omit<BulkLnkifyResult, 'lnkify'> & { lnkify?: Maybe<ResolversParentTypes['lnkify']> };
  CheckoutSessionResult: CheckoutSessionResult;
  CreateBioPageInput: CreateBioPageInput;
  CreateLnkifyInput: CreateLnkifyInput;
  CreateWebhookInput: CreateWebhookInput;
  CreatedApiKey: Omit<CreatedApiKey, 'apiKey'> & { apiKey: ResolversParentTypes['ApiKey'] };
  Domain: PrismaDomain;
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  LinkRule: LinkRule;
  LinkRuleInput: LinkRuleInput;
  LnkifyAnalytics: LnkifyAnalytics;
  LnkifyConnection: Omit<LnkifyConnection, 'items'> & { items: Array<ResolversParentTypes['lnkify']> };
  LnkifyTopItem: LnkifyTopItem;
  Mutation: Record<PropertyKey, never>;
  PortalSessionResult: PortalSessionResult;
  Query: Record<PropertyKey, never>;
  String: Scalars['String']['output'];
  Subscription: PrismaSubscription;
  UpdateAutoRefillInput: UpdateAutoRefillInput;
  UpdateBioLinkInput: UpdateBioLinkInput;
  UpdateBioPageInput: UpdateBioPageInput;
  UpdateLnkifyInput: UpdateLnkifyInput;
  UpdateWebhookInput: UpdateWebhookInput;
  UsageMeter: UsageMeter;
  User: PrismaUser;
  Webhook: PrismaWebhook;
  WebhookDelivery: PrismaWebhookDelivery;
  browser: browser;
  byChannelItem: byChannelItem;
  byCountryGraphItem: byCountryGraphItem;
  continent: continent;
  country: country;
  hit: PrismaHits;
  lnkify: PrismaLnkify;
  location: location;
  os: os;
  timezone: timezone;
}>;

export type ApiKeyResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ApiKey'] = ResolversParentTypes['ApiKey']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  expiresAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  last4?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lastUsedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  prefix?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type AuthPayloadResolvers<ContextType = Context, ParentType extends ResolversParentTypes['AuthPayload'] = ResolversParentTypes['AuthPayload']> = ResolversObject<{
  token?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  user?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
}>;

export type AutoRefillSettingResolvers<ContextType = Context, ParentType extends ResolversParentTypes['AutoRefillSetting'] = ResolversParentTypes['AutoRefillSetting']> = ResolversObject<{
  enabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  maxMonthlySpend?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  refillPackLinks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  thresholdPercent?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type BillingPlanResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BillingPlan'] = ResolversParentTypes['BillingPlan']> = ResolversObject<{
  description?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  displayPerMonth?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  displayPrice?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  features?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  interval?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  links?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  plan?: Resolver<ResolversTypes['Plan'], ParentType, ContextType>;
  priceId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  yearlyTotal?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type BioLinkResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BioLink'] = ResolversParentTypes['BioLink']> = ResolversObject<{
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  order?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type BioPageResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BioPage'] = ResolversParentTypes['BioPage']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  links?: Resolver<Array<ResolversTypes['BioLink']>, ParentType, ContextType>;
  slug?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  theme?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type BulkDeleteResultResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BulkDeleteResult'] = ResolversParentTypes['BulkDeleteResult']> = ResolversObject<{
  error?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  index?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  ok?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
}>;

export type BulkLnkifyResultResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BulkLnkifyResult'] = ResolversParentTypes['BulkLnkifyResult']> = ResolversObject<{
  error?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  index?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  lnkify?: Resolver<Maybe<ResolversTypes['lnkify']>, ParentType, ContextType>;
  ok?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
}>;

export type CheckoutSessionResultResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CheckoutSessionResult'] = ResolversParentTypes['CheckoutSessionResult']> = ResolversObject<{
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CreatedApiKeyResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CreatedApiKey'] = ResolversParentTypes['CreatedApiKey']> = ResolversObject<{
  apiKey?: Resolver<ResolversTypes['ApiKey'], ParentType, ContextType>;
  secret?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type DomainResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Domain'] = ResolversParentTypes['Domain']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  hostname?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  sslStatus?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  txtToken?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  verified?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  verifiedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type LinkRuleResolvers<ContextType = Context, ParentType extends ResolversParentTypes['LinkRule'] = ResolversParentTypes['LinkRule']> = ResolversObject<{
  target?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  value?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type LnkifyAnalyticsResolvers<ContextType = Context, ParentType extends ResolversParentTypes['LnkifyAnalytics'] = ResolversParentTypes['LnkifyAnalytics']> = ResolversObject<{
  topLinks?: Resolver<Array<ResolversTypes['LnkifyTopItem']>, ParentType, ContextType>;
  totalClicks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  totalLinks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  trackedLinks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type LnkifyConnectionResolvers<ContextType = Context, ParentType extends ResolversParentTypes['LnkifyConnection'] = ResolversParentTypes['LnkifyConnection']> = ResolversObject<{
  items?: Resolver<Array<ResolversTypes['lnkify']>, ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type LnkifyTopItemResolvers<ContextType = Context, ParentType extends ResolversParentTypes['LnkifyTopItem'] = ResolversParentTypes['LnkifyTopItem']> = ResolversObject<{
  hitCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  hostname?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lnkify?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type MutationResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = ResolversObject<{
  addBioLink?: Resolver<ResolversTypes['BioLink'], ParentType, ContextType, RequireFields<MutationaddBioLinkArgs, 'bioPageId' | 'input'>>;
  addDomain?: Resolver<ResolversTypes['Domain'], ParentType, ContextType, RequireFields<MutationaddDomainArgs, 'hostname'>>;
  createApiKey?: Resolver<ResolversTypes['CreatedApiKey'], ParentType, ContextType, RequireFields<MutationcreateApiKeyArgs, 'label'>>;
  createBioPage?: Resolver<ResolversTypes['BioPage'], ParentType, ContextType, RequireFields<MutationcreateBioPageArgs, 'input'>>;
  createCheckoutSession?: Resolver<ResolversTypes['CheckoutSessionResult'], ParentType, ContextType, RequireFields<MutationcreateCheckoutSessionArgs, 'priceId'>>;
  createLnkifies?: Resolver<Array<ResolversTypes['BulkLnkifyResult']>, ParentType, ContextType, RequireFields<MutationcreateLnkifiesArgs, 'inputs'>>;
  createLnkify?: Resolver<ResolversTypes['String'], ParentType, ContextType, RequireFields<MutationcreateLnkifyArgs, 'target'>>;
  createPortalSession?: Resolver<ResolversTypes['PortalSessionResult'], ParentType, ContextType>;
  createWebhook?: Resolver<ResolversTypes['Webhook'], ParentType, ContextType, RequireFields<MutationcreateWebhookArgs, 'input'>>;
  deleteAccount?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  deleteBioLink?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationdeleteBioLinkArgs, 'id'>>;
  deleteBioPage?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationdeleteBioPageArgs, 'id'>>;
  deleteDomain?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationdeleteDomainArgs, 'id'>>;
  deleteLnkifies?: Resolver<Array<ResolversTypes['BulkDeleteResult']>, ParentType, ContextType, RequireFields<MutationdeleteLnkifiesArgs, 'ids'>>;
  deleteWebhook?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationdeleteWebhookArgs, 'id'>>;
  login?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationloginArgs, 'email' | 'password'>>;
  logout?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  resetPassword?: Resolver<Maybe<ResolversTypes['AuthPayload']>, ParentType, ContextType, RequireFields<MutationresetPasswordArgs, 'newPassword' | 'oldPassword'>>;
  revokeApiKey?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationrevokeApiKeyArgs, 'id'>>;
  signup?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationsignupArgs, 'email' | 'name' | 'password'>>;
  updateAutoRefill?: Resolver<ResolversTypes['AutoRefillSetting'], ParentType, ContextType, RequireFields<MutationupdateAutoRefillArgs, 'input'>>;
  updateBioLink?: Resolver<ResolversTypes['BioLink'], ParentType, ContextType, RequireFields<MutationupdateBioLinkArgs, 'id' | 'input'>>;
  updateBioPage?: Resolver<ResolversTypes['BioPage'], ParentType, ContextType, RequireFields<MutationupdateBioPageArgs, 'id' | 'input'>>;
  updateLnkifies?: Resolver<Array<ResolversTypes['BulkLnkifyResult']>, ParentType, ContextType, RequireFields<MutationupdateLnkifiesArgs, 'inputs'>>;
  updateWebhook?: Resolver<ResolversTypes['Webhook'], ParentType, ContextType, RequireFields<MutationupdateWebhookArgs, 'id' | 'input'>>;
  verifyDomain?: Resolver<ResolversTypes['Domain'], ParentType, ContextType, RequireFields<MutationverifyDomainArgs, 'id'>>;
}>;

export type PortalSessionResultResolvers<ContextType = Context, ParentType extends ResolversParentTypes['PortalSessionResult'] = ResolversParentTypes['PortalSessionResult']> = ResolversObject<{
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type QueryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = ResolversObject<{
  bioPage?: Resolver<Maybe<ResolversTypes['BioPage']>, ParentType, ContextType, RequireFields<QuerybioPageArgs, 'slug'>>;
  bioPages?: Resolver<Array<ResolversTypes['BioPage']>, ParentType, ContextType>;
  domains?: Resolver<Array<ResolversTypes['Domain']>, ParentType, ContextType>;
  getApiKeys?: Resolver<Array<ResolversTypes['ApiKey']>, ParentType, ContextType>;
  getLnkifyInfo?: Resolver<Maybe<ResolversTypes['lnkify']>, ParentType, ContextType, RequireFields<QuerygetLnkifyInfoArgs, 'id'>>;
  getTargetByLnkify?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType, RequireFields<QuerygetTargetByLnkifyArgs, 'lnkify'>>;
  getUserInfo?: Resolver<Maybe<ResolversTypes['User']>, ParentType, ContextType>;
  hit?: Resolver<Maybe<ResolversTypes['hit']>, ParentType, ContextType, RequireFields<QueryhitArgs, 'id'>>;
  lnkifyAnalytics?: Resolver<ResolversTypes['LnkifyAnalytics'], ParentType, ContextType>;
  lnkifyConnection?: Resolver<ResolversTypes['LnkifyConnection'], ParentType, ContextType, Partial<QuerylnkifyConnectionArgs>>;
  meAutoRefill?: Resolver<Maybe<ResolversTypes['AutoRefillSetting']>, ParentType, ContextType>;
  meSub?: Resolver<Maybe<ResolversTypes['Subscription']>, ParentType, ContextType>;
  meUsage?: Resolver<Maybe<ResolversTypes['UsageMeter']>, ParentType, ContextType>;
  ping?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  plans?: Resolver<Array<ResolversTypes['BillingPlan']>, ParentType, ContextType>;
  targetUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType, RequireFields<QuerytargetUrlArgs, 'lnkify'>>;
  webhookDeliveries?: Resolver<Array<ResolversTypes['WebhookDelivery']>, ParentType, ContextType, RequireFields<QuerywebhookDeliveriesArgs, 'webhookId'>>;
  webhooks?: Resolver<Array<ResolversTypes['Webhook']>, ParentType, ContextType>;
}>;

export type SubscriptionResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Subscription'] = ResolversParentTypes['Subscription']> = ResolversObject<{
  anchorDay?: SubscriptionResolver<ResolversTypes['Int'], "anchorDay", ParentType, ContextType>;
  cancelAtPeriodEnd?: SubscriptionResolver<ResolversTypes['Boolean'], "cancelAtPeriodEnd", ParentType, ContextType>;
  currentPeriodEnd?: SubscriptionResolver<Maybe<ResolversTypes['String']>, "currentPeriodEnd", ParentType, ContextType>;
  currentPeriodStart?: SubscriptionResolver<Maybe<ResolversTypes['String']>, "currentPeriodStart", ParentType, ContextType>;
  id?: SubscriptionResolver<ResolversTypes['ID'], "id", ParentType, ContextType>;
  plan?: SubscriptionResolver<ResolversTypes['Plan'], "plan", ParentType, ContextType>;
  status?: SubscriptionResolver<ResolversTypes['SubscriptionStatus'], "status", ParentType, ContextType>;
}>;

export type UsageMeterResolvers<ContextType = Context, ParentType extends ResolversParentTypes['UsageMeter'] = ResolversParentTypes['UsageMeter']> = ResolversObject<{
  allowance?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  linksCreated?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  periodEnd?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  periodStart?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  refillLinks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type UserResolvers<ContextType = Context, ParentType extends ResolversParentTypes['User'] = ResolversParentTypes['User']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  email?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lnkifies?: Resolver<Maybe<Array<ResolversTypes['lnkify']>>, ParentType, ContextType, Partial<UserlnkifiesArgs>>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type WebhookResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Webhook'] = ResolversParentTypes['Webhook']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  enabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  events?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type WebhookDeliveryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['WebhookDelivery'] = ResolversParentTypes['WebhookDelivery']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  event?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  response?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type browserResolvers<ContextType = Context, ParentType extends ResolversParentTypes['browser'] = ResolversParentTypes['browser']> = ResolversObject<{
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  version?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type byChannelItemResolvers<ContextType = Context, ParentType extends ResolversParentTypes['byChannelItem'] = ResolversParentTypes['byChannelItem']> = ResolversObject<{
  channel?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type byCountryGraphItemResolvers<ContextType = Context, ParentType extends ResolversParentTypes['byCountryGraphItem'] = ResolversParentTypes['byCountryGraphItem']> = ResolversObject<{
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  country?: Resolver<Maybe<ResolversTypes['country']>, ParentType, ContextType>;
}>;

export type continentResolvers<ContextType = Context, ParentType extends ResolversParentTypes['continent'] = ResolversParentTypes['continent']> = ResolversObject<{
  code?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type countryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['country'] = ResolversParentTypes['country']> = ResolversObject<{
  code?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type hitResolvers<ContextType = Context, ParentType extends ResolversParentTypes['hit'] = ResolversParentTypes['hit']> = ResolversObject<{
  bioLinkId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  browser?: Resolver<Maybe<ResolversTypes['browser']>, ParentType, ContextType>;
  channel?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  createdAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  ip?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  isp?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  lnkify?: Resolver<Maybe<ResolversTypes['lnkify']>, ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['location']>, ParentType, ContextType>;
  matchedRuleId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  os?: Resolver<Maybe<ResolversTypes['os']>, ParentType, ContextType>;
  timezone?: Resolver<Maybe<ResolversTypes['timezone']>, ParentType, ContextType>;
  type?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  updatedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type lnkifyResolvers<ContextType = Context, ParentType extends ResolversParentTypes['lnkify'] = ResolversParentTypes['lnkify']> = ResolversObject<{
  byChannel?: Resolver<Maybe<Array<Maybe<ResolversTypes['byChannelItem']>>>, ParentType, ContextType>;
  byCountryGraph?: Resolver<Maybe<Array<Maybe<ResolversTypes['byCountryGraphItem']>>>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  domain?: Resolver<Maybe<ResolversTypes['Domain']>, ParentType, ContextType>;
  enableTracking?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  hitCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  hits?: Resolver<Maybe<Array<Maybe<ResolversTypes['hit']>>>, ParentType, ContextType, Partial<lnkifyhitsArgs>>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lnkify?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  qrCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType, Partial<lnkifyqrCodeArgs>>;
  rules?: Resolver<Maybe<Array<ResolversTypes['LinkRule']>>, ParentType, ContextType>;
  target?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  user?: Resolver<Maybe<ResolversTypes['User']>, ParentType, ContextType>;
}>;

export type locationResolvers<ContextType = Context, ParentType extends ResolversParentTypes['location'] = ResolversParentTypes['location']> = ResolversObject<{
  city?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  continent?: Resolver<Maybe<ResolversTypes['continent']>, ParentType, ContextType>;
  country?: Resolver<Maybe<ResolversTypes['country']>, ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postal?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type osResolvers<ContextType = Context, ParentType extends ResolversParentTypes['os'] = ResolversParentTypes['os']> = ResolversObject<{
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  version?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type timezoneResolvers<ContextType = Context, ParentType extends ResolversParentTypes['timezone'] = ResolversParentTypes['timezone']> = ResolversObject<{
  abbreviation?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  offset?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
}>;

export type Resolvers<ContextType = Context> = ResolversObject<{
  ApiKey?: ApiKeyResolvers<ContextType>;
  AuthPayload?: AuthPayloadResolvers<ContextType>;
  AutoRefillSetting?: AutoRefillSettingResolvers<ContextType>;
  BillingPlan?: BillingPlanResolvers<ContextType>;
  BioLink?: BioLinkResolvers<ContextType>;
  BioPage?: BioPageResolvers<ContextType>;
  BulkDeleteResult?: BulkDeleteResultResolvers<ContextType>;
  BulkLnkifyResult?: BulkLnkifyResultResolvers<ContextType>;
  CheckoutSessionResult?: CheckoutSessionResultResolvers<ContextType>;
  CreatedApiKey?: CreatedApiKeyResolvers<ContextType>;
  Domain?: DomainResolvers<ContextType>;
  LinkRule?: LinkRuleResolvers<ContextType>;
  LnkifyAnalytics?: LnkifyAnalyticsResolvers<ContextType>;
  LnkifyConnection?: LnkifyConnectionResolvers<ContextType>;
  LnkifyTopItem?: LnkifyTopItemResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  PortalSessionResult?: PortalSessionResultResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  Subscription?: SubscriptionResolvers<ContextType>;
  UsageMeter?: UsageMeterResolvers<ContextType>;
  User?: UserResolvers<ContextType>;
  Webhook?: WebhookResolvers<ContextType>;
  WebhookDelivery?: WebhookDeliveryResolvers<ContextType>;
  browser?: browserResolvers<ContextType>;
  byChannelItem?: byChannelItemResolvers<ContextType>;
  byCountryGraphItem?: byCountryGraphItemResolvers<ContextType>;
  continent?: continentResolvers<ContextType>;
  country?: countryResolvers<ContextType>;
  hit?: hitResolvers<ContextType>;
  lnkify?: lnkifyResolvers<ContextType>;
  location?: locationResolvers<ContextType>;
  os?: osResolvers<ContextType>;
  timezone?: timezoneResolvers<ContextType>;
}>;

