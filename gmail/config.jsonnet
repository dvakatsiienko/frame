// gmail filters as code — `gmailctl apply --config ~/frame/gmail`.
// the blocklist is the only thing edited by hand (or by the x-ray «gmail: block sender» command);
// every entry becomes a delete-on-arrival filter. gmail's own spam classification stays untouched.
local blocklist = import 'blocklist.json';

local me = 'imagnum.satellite@gmail.com';

// gmail search syntax has no regex: `from:` matches the address, the domain, or the display name.
local fromAny(list) = { or: [{ from: item } for item in list] };

local deleteRule(name, list) =
  if std.length(list) == 0 then [] else [{
    filter: fromAny(list),
    actions: { delete: true },
  }];

// a sender whose billing mail stays wanted, with one kind of promo trashed by its words. gmail
// matches whole words only, so every inflected form is listed.
local promoRule(sender, words) = [{
  filter: { and: [{ from: sender }, { or: [{ query: w } for w in words] }] },
  actions: { delete: true },
}];

{
  version: 'v1alpha3',
  author: { name: 'Dima Vakatsiienko', email: me },
  rules:
    deleteRule('address', blocklist.address)
    + deleteRule('domain', ['@' + d for d in blocklist.domain])
    + deleteRule('name', blocklist.name)
    // tax cabinet: InfoTax delivery notices kept but out of the inbox; no email toggle in the cabinet (dima, 2026-11-03)
    + [{
      filter: { and: [{ from: 'e.cabinet@tax.gov.ua' }, { subject: 'InfoTax' }] },
      actions: { archive: true, markRead: true },
    }]
    // npm has no switch for its publish notices. only our release job's go quiet: a publish from anywhere else still
    // lands in the inbox, the one sign of a stolen account (dima, 2026-12-22)
    + [{
      filter: { and: [
        { from: 'support@npmjs.com' },
        { subject: 'Successfully published' },
        { query: '"from GitHub Actions"' },
        { query: '"dvakatsiienko/bytes"' },
      ] },
      actions: { archive: true, markRead: true },
    }]
    // lanet isp: the autopay nag has no unsubscribe link (dima, 2026-09-28)
    + promoRule('info@lanet.ua', [
      'автоплатіж', 'автоплатежу', 'автоплатежем', 'автоплатежі',
      'автооплата', 'автооплату', 'автооплати', 'автооплатою',
    ]),
}
