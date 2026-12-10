---
title: "convex-email: Email for Convex, both ways"
description: "Send and receive email in Convex, on Resend or Amazon SES. Build inboxes, support desks and reply-by-email into your app, with every message, delivery event, suppression and thread stored in your deployment."
layout: hextra-home
toc: false
---

<div class="ce-home">

<div class="ce-hero">

{{< hextra/hero-badge link="/verified-live/" >}}
Released and tested live on Resend and Amazon SES&nbsp;→
{{< /hextra/hero-badge >}}

{{< hextra/hero-headline >}}
Email for Convex, both ways.
{{< /hextra/hero-headline >}}

<div class="ce-hero-lead">

{{< hextra/hero-subtitle >}}
Send **and receive** email in Convex, on Resend or Amazon SES. Build inboxes, support desks and reply-by-email into your app, with every message, delivery event, suppression and thread stored in your deployment.
{{< /hextra/hero-subtitle >}}

</div>

<div class="ce-install">

```sh
bun add @sayedhfatimi/convex-email
```

<a class="ce-npm" href="https://www.npmjs.com/package/@sayedhfatimi/convex-email"><svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path fill="#cb3837" d="M0 0h16v16H0z"/><path fill="#fff" d="M3 3h10v10h-2.5V5.5H8V13H3z"/></svg><span>@sayedhfatimi/convex-email on npm</span></a>

</div>

<div class="ce-ctas">

{{< hextra/hero-button text="Get started" link="/get-started/" >}}
{{< hextra/hero-button text="Live demo" link="https://demo.convex-email.dev" >}}

</div>

</div>

<div class="ce-section">

{{< hextra/hero-section >}}
What it does
{{< /hextra/hero-section >}}

<p class="ce-section-lead">One client class, <code>Email</code>, for mail in and mail out. Your app supplies the provider credentials from a callback, per use; the component uses them in memory and never stores them.</p>

{{< hextra/feature-grid >}}
  {{< hextra/feature-card
    title="Inbound and outbound"
    subtitle="Received mail is parsed, its HTML cleaned, with SPF, DKIM and DMARC verdicts, and handed to your `onInbound` mutation. `mail.send` returns an id at once and delivers in the background, with retries."
    link="/inbound/"
  >}}
  {{< hextra/feature-card
    title="Resend and Amazon SES"
    subtitle="One `Email` client for both. Move from Resend to SES, and back, by flipping `sendVia`: suppressions, unsubscribes and threads come with you."
    link="/providers/"
  >}}
  {{< hextra/feature-card
    title="Threads, ready for tickets"
    subtitle="A reply joins the thread of the message it answers, and `parent` names the message of yours it answers. Group mail by thread, not by sender."
    link="/guides/support-desk/"
  >}}
  {{< hextra/feature-card
    title="Suppression and one-click unsubscribe"
    subtitle="Hard bounces and complaints suppress the address for later sends. RFC 8058 `List-Unsubscribe` headers with signed links, per category."
    link="/delivery-events/"
  >}}
  {{< hextra/feature-card
    title="Tenants"
    subtitle="One deployment can serve several customers, each with their own provider account. Suppressions, unsubscribes and threads stay inside the tenant."
    link="/tenants/"
  >}}
  {{< hextra/feature-card
    title="Delivery-event audit trail"
    subtitle="Every webhook is verified, and sent, delivered, bounced, complained and the rest are appended to the message's event log, duplicates ignored. An optional `onEvent` hook tells your app."
    link="/delivery-events/"
  >}}
{{< /hextra/feature-grid >}}

</div>

<div class="ce-section">

{{< hextra/hero-section >}}
What you can build
{{< /hextra/hero-section >}}

<p class="ce-section-lead">Walkthroughs with type-checked code. Who may read, answer or receive what stays in your app's own tables; the component moves the mail.</p>

{{< hextra/feature-grid >}}
  {{< use-case title="Support desk" link="/guides/support-desk/" >}}
Mail to one address becomes a ticket per thread, with a status and an assignee. The thread, not the sender, decides which ticket a message belongs to.
  {{< /use-case >}}
  {{< use-case title="Reply by email" link="/guides/reply-by-email/" >}}
People answer your notification emails and the answer is posted as their comment, acting only when the reply answers a notification you sent to that person.
  {{< /use-case >}}
  {{< use-case title="Team inbox per tenant" link="/guides/team-inbox/" >}}
Each tenant gets its own inbound address and its own inbox, with the tenant worked out from the recipient address.
  {{< /use-case >}}
  {{< use-case title="Staff mailboxes and forwarding" link="/guides/team-inbox/#the-teams-screens" >}}
Your staff read and answer a shared inbox in your app. Send `billing@` to whoever does billing this month, or a message to someone's own mailbox, with [Forward to a person](/guides/forward-to-a-person/).
  {{< /use-case >}}
  {{< use-case title="Newsletter" link="/guides/newsletter/" >}}
People subscribe from your app and every issue goes to each subscriber on the bulk lane, with one-click unsubscribe headers per category.
  {{< /use-case >}}
  {{< use-case title="Audit trail" link="/guides/audit-trail/" >}}
Every message keeps its delivery events. `cleanup` frees stored bodies and keeps message rows and events; only `cleanup({ purge: true })` deletes them, on the schedule you choose.
  {{< /use-case >}}
{{< /hextra/feature-grid >}}

</div>

<div class="ce-docs-cta">

{{< hextra/hero-section heading="h3" >}}
Read the docs
{{< /hextra/hero-section >}}

<p>Start with <a href="/get-started/">Get started</a>: install, connect Resend or Amazon SES, and send in test mode. Then <a href="/sending/">Sending</a>, <a href="/inbound/">Inbound mail</a> and the <a href="/guides/">Guides</a>.</p>

</div>

</div>
