# Neuvillette 网站兼容性分析报告

分析时间: 2026-06-25T18:34:51.848Z
分析站点: 1000
成功获取: 955
获取失败: 37

## WAF/CDN 分布 (Top 10)
  - Cloudflare: 258 个站点
  - AWS CloudFront: 157 个站点
  - nginx: 113 个站点
  - Varnish: 106 个站点
  - Akamai: 92 个站点
  - Apache: 70 个站点
  - F5/Shape Security: 27 个站点
  - DataDome: 20 个站点
  - Fastly: 18 个站点
  - Azure WAF: 16 个站点

## CAPTCHA 类型分布
  - Generic CAPTCHA: 447 个站点
  - reCAPTCHA: 39 个站点
  - Arkose Labs / FunCaptcha: 7 个站点
  - GeeTest: 7 个站点
  - Cloudflare Turnstile: 7 个站点
  - hCaptcha: 2 个站点

## 前端框架分布 (Top 15)
  - Next.js: 144 个站点
  - jQuery: 133 个站点
  - WordPress: 94 个站点
  - Angular: 45 个站点
  - Bootstrap: 42 个站点
  - Vue.js: 37 个站点
  - React: 28 个站点
  - Django: 18 个站点
  - Gatsby: 17 个站点
  - Nuxt.js: 17 个站点
  - Alpine.js: 15 个站点
  - Drupal: 15 个站点
  - Tailwind CSS: 13 个站点
  - Astro: 12 个站点
  - Svelte: 11 个站点

## 风险级别分布
  - medium: 311 个站点
  - high: 467 个站点
  - critical: 88 个站点
  - low: 134 个站点

## 兼容性优化建议

### 高风险站点 (555 个)
  - instagram.com: risk=high, waf=[none], captcha=[Arkose Labs / FunCaptcha, Generic CAPTCHA]
  - x.com: risk=critical, waf=[Cloudflare], captcha=[Arkose Labs / FunCaptcha, Generic CAPTCHA]
  - yahoo.com: risk=high, waf=[none], captcha=[Generic CAPTCHA]
  - amazon.com: risk=critical, waf=[AWS CloudFront], captcha=[Generic CAPTCHA]
  - netflix.com: risk=high, waf=[none], captcha=[Generic CAPTCHA]
  - linkedin.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - microsoft.com: risk=high, waf=[Akamai], captcha=[none]
  - twitch.tv: risk=high, waf=[none], captcha=[Generic CAPTCHA]
  - pinterest.com: risk=high, waf=[none], captcha=[reCAPTCHA, Arkose Labs / FunCaptcha, Generic CAPTCHA]
  - github.com: risk=high, waf=[none], captcha=[Generic CAPTCHA]
  - spotify.com: risk=high, waf=[Varnish], captcha=[reCAPTCHA, Generic CAPTCHA]
  - quora.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - stackoverflow.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - chatgpt.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - discord.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - paypal.com: risk=high, waf=[Varnish], captcha=[Generic CAPTCHA]
  - nytimes.com: risk=high, waf=[DataDome], captcha=[Generic CAPTCHA]
  - vimeo.com: risk=high, waf=[Cloudflare, Varnish], captcha=[none]
  - medium.com: risk=high, waf=[Cloudflare], captcha=[Generic CAPTCHA]
  - walmart.com: risk=high, waf=[Akamai], captcha=[reCAPTCHA, Generic CAPTCHA]
  ... and 535 more

### 建议新增站点 Profile (482 个)
  - ads.google.com (commerce): waf=[], cdn=[unknown], fw=[]
  - cloud.google.com (developer): waf=[], cdn=[unknown], fw=[]
  - blog.google (news): waf=[], cdn=[unknown], fw=[]
  - onedrive.live.com (storage): waf=[Akamai], cdn=[Akamai], fw=[jQuery]
  - sqlservercentral.com (developer): waf=[Varnish, nginx], cdn=[Varnish], fw=[jQuery, WordPress]
  - amazon.co.jp (commerce): waf=[AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - amazon.co.uk (commerce): waf=[AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - amazon.de (commerce): waf=[AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - amazon.in (commerce): waf=[AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - wildberries.ru (commerce): waf=[], cdn=[unknown], fw=[]
  - homedepot.com (commerce): waf=[Akamai], cdn=[Akamai], fw=[]
  - costco.com (commerce): waf=[Akamai, F5/Shape Security], cdn=[Akamai], fw=[Next.js]
  - ikea.com (commerce): waf=[Cloudflare], cdn=[Cloudflare], fw=[Svelte, Astro]
  - hm.com (commerce): waf=[Akamai], cdn=[Akamai], fw=[]
  - shein.com (commerce): waf=[Cloudflare], cdn=[Cloudflare], fw=[Vue.js]
  - temu.com (commerce): waf=[Varnish], cdn=[AWS CloudFront], fw=[]
  - wayfair.com (commerce): waf=[Cloudflare, DataDome, PerimeterX/HUMAN], cdn=[Cloudflare], fw=[Next.js]
  - coupang.com (commerce): waf=[Akamai], cdn=[Akamai], fw=[]
  - gmarket.co.kr (commerce): waf=[Cloudflare], cdn=[Cloudflare], fw=[]
  - line.me (messaging): waf=[AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - nicovideo.jp (video): waf=[AWS CloudFront, Apache], cdn=[AWS CloudFront], fw=[]
  - zhihu.com (knowledge): waf=[], cdn=[unknown], fw=[React]
  - csdn.net (developer): waf=[], cdn=[unknown], fw=[Vue.js, jQuery]
  - lg.com (commerce): waf=[Akamai], cdn=[Akamai], fw=[Next.js]
  - apnews.com (news): waf=[Cloudflare], cdn=[Cloudflare], fw=[Vue.js]
  - wsj.com (news): waf=[DataDome, AWS CloudFront], cdn=[AWS CloudFront], fw=[]
  - economist.com (news): waf=[Cloudflare], cdn=[Cloudflare], fw=[]
  - forbes.com (news): waf=[DataDome, Varnish], cdn=[Fastly], fw=[Angular]
  - businessinsider.com (news): waf=[Varnish], cdn=[Fastly], fw=[Angular]
  - techcrunch.com (news): waf=[Cloudflare, nginx], cdn=[unknown], fw=[WordPress]