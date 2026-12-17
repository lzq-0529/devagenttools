// Centralized Domain-Aware Adsterra Native Banner Loader (Clean 4:1 Native Only — Zero Popunders)
window.QINGJIAO_ADS = {
  "enabled": true,
  "domains": {
    "radar.qingjiaolab.com": {
      "websiteId": 6287062,
      "format": "Native Banner (4:1)",
      "preferredSlot": "mid",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/92b7b595153c862315dc7211903b658d",
      "containerId": "container-92b7b595153c862315dc7211903b658d"
    },
    "tools.qingjiaolab.com": {
      "websiteId": 6287063,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/71ef48086b651adedcc693380575e23c",
      "containerId": "container-71ef48086b651adedcc693380575e23c"
    },
    "dev.qingjiaolab.com": {
      "websiteId": 6287064,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "top",
      "scriptSrc": "https://bauval.org/21/1075641e8ffe11647198bd8d5bf8ce9c",
      "containerId": "container-1075641e8ffe11647198bd8d5bf8ce9c"
    },
    "time.qingjiaolab.com": {
      "websiteId": 6287163,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/507d8458c78778d18c196bf34dbc428e",
      "containerId": "container-507d8458c78778d18c196bf34dbc428e"
    },
    "calc.qingjiaolab.com": {
      "websiteId": 6287165,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/9ac4f9e99f4ce6651ed095f60aa3ef31",
      "containerId": "container-9ac4f9e99f4ce6651ed095f60aa3ef31"
    },
    "text.qingjiaolab.com": {
      "websiteId": 6287166,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/97dee87f36f961f6dbfdc6cb39a4fb6a",
      "containerId": "container-97dee87f36f961f6dbfdc6cb39a4fb6a"
    },
    "img.qingjiaolab.com": {
      "websiteId": 6287418,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/01718cb2ce24c40661f62d042da430a2",
      "containerId": "container-01718cb2ce24c40661f62d042da430a2"
    },
    "draw.qingjiaolab.com": {
      "websiteId": 6287420,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/b9d1047fab20827368a06c26bbd9f600",
      "containerId": "container-b9d1047fab20827368a06c26bbd9f600"
    },
    "cyber.qingjiaolab.com": {
      "websiteId": 6287421,
      "format": "Native Banner (4:1)",
      "preferredSlot": "bottom",
      "fallbackSlot": "bottom",
      "scriptSrc": "https://bauval.org/21/d04f7e1d480c9a6fab1ce175800249c5",
      "containerId": "container-d04f7e1d480c9a6fab1ce175800249c5"
    }
  },
  "excludedDomains": [
    "global.qingjiaolab.com",
    "qingjiaolab.com",
    "www.qingjiaolab.com"
  ]
};
(function initAds(){
  var cfg = window.QINGJIAO_ADS;
  if (!cfg || !cfg.enabled) return;
  var host = (window.location.hostname || '').toLowerCase();
  if ((cfg.excludedDomains || []).indexOf(host) !== -1) return;
  var unit = (cfg.domains || {})[host];
  if (!unit || !unit.scriptSrc || !unit.containerId) return;
  function mount(){
    if (document.getElementById(unit.containerId)) return true;
    var target = document.querySelector('.ad-slot[data-slot="' + (unit.preferredSlot || 'mid') + '"]')
      || document.querySelector('.ad-slot[data-slot="' + (unit.fallbackSlot || 'bottom') + '"]')
      || document.querySelector('.ad-slot');
    if (!target) return false;
    target.classList.add('active');
    var box = document.createElement('div');
    box.id = unit.containerId;
    target.appendChild(box);
    var s = document.createElement('script');
    s.async = true;
    s.setAttribute('fetchpriority', 'high');
    s.setAttribute('data-cfasync', 'false');
    s.src = unit.scriptSrc;
    target.appendChild(s);
    return true;
  }
  if (mount()) return;
  var obs = null;
  function tryMount(){
    if (mount() && obs) { obs.disconnect(); obs = null; }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryMount, { once: true });
  }
  if (typeof MutationObserver !== 'undefined') {
    obs = new MutationObserver(tryMount);
    obs.observe(document.documentElement || document.body, { childList: true, subtree: true });
    setTimeout(function(){ if (obs) { obs.disconnect(); obs = null; } }, 15000);
  }
})();
