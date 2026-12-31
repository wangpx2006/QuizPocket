"""Run after node build.mjs with playwright and Chromium installed."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile, shutil, json

class Static(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=tmp,**kwargs)

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    root=Path(tmp)/"quiz"
    shutil.copytree("dist",root)
    server=ThreadingHTTPServer(("127.0.0.1",0),Static)
    Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}/quiz/"
    browser=pw.chromium.launch()
    errors=[]
    def page():
        t=c.new_page()
        t.set_default_timeout(4500)
        t.on("pageerror",lambda e:errors.append(str(e)))
        t.on("request",lambda r:errors.append(r.url) if not r.url.startswith(url) else None)
        t.goto(url)
        t.locator("#ready").get_by_text("可离线使用").wait_for()
        t.locator(".q-review").wait_for()
        return t
    def click(x):t.get_by_text(x,exact=True).first.click()
    def wait(x):t.get_by_text(x,exact=True).first.wait_for()
    def layout():assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
    for width in (360,393,1280):
        c=browser.new_context(viewport={"width":width,"height":830})
        t=page()
        layout()
        c.set_offline(True)
        t.close()
        t=page()
        click("全部章节")
        t.locator("dialog input").first.check()
        t.locator("dialog button").filter(has_text="确定").click()
        wait("可选 4 题")
        t.locator("input[type=number]").fill("2")
        click("开始练习")
        t.locator(".q-option").first.click()
        wait("答错了")
        layout()
        click("标为不确定")
        click("下一题")
        click("不确定，查看答案")
        wait("答案解析")
        click("返回刷题")
        t.locator(".q-review strong").first.wait_for()
        assert t.locator(".q-review strong").all_text_contents()==["1 题","2 题","2 题"]
        t.locator(".q-stats summary").first.click()
        wait("首次作答正确率")
        click("合并复测")
        wait("可选 2 题")
        click("开始练习")
        t.locator(".q-option").nth(1).click()
        wait("答对了")
        t.locator(".q-sync").filter(has_text="正在保存").wait_for(state="hidden")
        t.reload()
        t.locator(".q-stem").filter(has_text="中位数").wait_for()
        click("退出并稍后继续")
        t.locator(".nx-select").last.click()
        t.locator("dialog").get_by_text("独立考核").click()
        t.locator("input[type=number]").fill("1")
        click("开始考核")
        t.locator(".q-option").nth(1).click()
        assert not t.locator(".q-feedback").count()
        click("交卷并批改")
        wait("答对了")
        click("返回刷题")
        wait("过往记录")
        layout()
        print("Offline practice, review, resume, exam OK",width)
        if width!=1280:c.close()
    c.set_offline(False)
    bank=root/"bank.json"
    data=json.loads(bank.read_text(encoding="utf8"))
    data["edition"]="更新示例"
    data["questions"][0].update(stem="更新后的题干",version=2)
    bank.write_text(json.dumps(data),encoding="utf8")
    sw=root/"sw.js"
    sw.write_text(sw.read_text(encoding="utf8").replace('revision="','revision="next-'),encoding="utf8")
    t.evaluate("async()=>await (await navigator.serviceWorker.ready).update()")
    t.locator("#ready").filter(has_text="更新已就绪").wait_for()
    t.close()
    c.set_offline(True)
    t=page()
    t.locator("#edition").filter(has_text="更新示例").wait_for()
    t.locator(".q-history a").first.click()
    t.locator(".q-stem").filter(has_text="算术平均数").wait_for()
    click("返回刷题")
    click("开始练习")
    wait("更新后的题干")
    print("Update, original session and subdirectory scope OK")
    assert not errors,errors
    browser.close()
    server.shutdown()
