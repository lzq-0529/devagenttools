// Centralized Adsterra Slot Loader for QingJiao Traffic Matrix
// Fill in your Adsterra Native Banner / Display Banner script URLs after approval.
// Strictly clean Display & Native Banners only (NO popunders / intrusive redirects).
window.QINGJIAO_ADS = {
  enabled: false,
  slots: {
    top: { scriptSrc: "", containerId: "" },
    mid: { scriptSrc: "", containerId: "" },
    bottom: { scriptSrc: "", containerId: "" }
  }
};
(function initAds() {
  if (!window.QINGJIAO_ADS || !window.QINGJIAO_ADS.enabled) return;
  document.querySelectorAll(".ad-slot[data-slot]").forEach(function(el) {
    var key = el.getAttribute("data-slot");
    var cfg = window.QINGJIAO_ADS.slots[key];
    if (!cfg || !cfg.scriptSrc) return;
    el.classList.add("active");
    if (cfg.containerId) {
      var box = document.createElement("div");
      box.id = cfg.containerId;
      el.appendChild(box);
    }
    var s = document.createElement("script");
    s.async = true;
    s.setAttribute("data-cfasync", "false");
    s.src = cfg.scriptSrc;
    el.appendChild(s);
  });
})();
