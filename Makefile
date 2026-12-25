# Study with Jerry · Tiếng Trung HSK · NestJS + Next.js + Ant Design + PostgreSQL
#
#   make          xem lệnh, đường dẫn và tài khoản dùng thử
#   make dev        bật PostgreSQL (Docker), build, chạy server ở http://localhost:3100
#   make docker-up  chạy cả ứng dụng trong Docker ở http://localhost:8080
#
# Mọi lệnh ở đây chỉ dùng database dev trong Docker (127.0.0.1:$(DB_PORT)); không đọc file .env,
# nên không bao giờ ghi vào database thật. Tài khoản dưới đây chỉ dùng cho máy dev.

SHELL := /bin/bash
.DEFAULT_GOAL := help

PORT          ?= 3100
WEB_DEV_PORT  ?= 3101
DB_PORT       ?= 5434
APP_PORT      ?= 8080
HSK_SOURCE    ?= $(HOME)/Downloads/Study-with-Jerry
HSK56_SOURCE  ?= $(HOME)/Downloads/Jerry_HSK_1-6_v11_5400_Render
DEV_DB_URL    := postgres://swj:swj@127.0.0.1:$(DB_PORT)/swj
ADMIN_USER    ?= admin
ADMIN_PASS    ?= admin-dev-2026
DEMO_USER     ?= hocvien
DEMO_PASS     ?= hocvien-2026

DEV_ENV := NODE_ENV=development PORT=$(PORT) DATABASE_URL=$(DEV_DB_URL) ADMIN_USERNAME=$(ADMIN_USER) \
	ADMIN_PASSWORD=$(ADMIN_PASS) COOKIE_SECURE=false

B := \033[1m
G := \033[32m
C := \033[36m
D := \033[2m
R := \033[0m

.PHONY: help urls install db db-stop build migrate seed dev web-dev test typecheck clean-db format format-check import-book import-hsk import-hsk56 import-media docker-up docker-down docker-logs

help: ## Xem lệnh và đường dẫn
	@printf "\n$(B)Study with Jerry · Tiếng Trung HSK$(R) $(D)· NestJS + Next.js + Ant Design + PostgreSQL$(R)\n\n"
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*## "}{printf "  $(C)make %-10s$(R) %s\n", $$1, $$2}'
	@$(MAKE) --no-print-directory urls

urls: ## In các đường dẫn và tài khoản dùng thử
	@printf "\n$(B)Trang học viên$(R)  (phải đăng nhập mới học được)\n"
	@printf "  Đăng nhập      $(G)http://localhost:$(PORT)/dang-nhap/$(R)\n"
	@printf "  Đăng ký        $(G)http://localhost:$(PORT)/dang-ky/$(R)   $(D)chờ admin duyệt$(R)\n"
	@printf "  Tổng quan      $(G)http://localhost:$(PORT)/$(R)\n"
	@printf "  Khóa học       $(G)http://localhost:$(PORT)/khoa-hoc/$(R)\n"
	@printf "  Học HSK 1      $(G)http://localhost:$(PORT)/hoc/?course=hsk-1$(R)\n"
	@printf "  Học Hán ngữ 1  $(G)http://localhost:$(PORT)/hoc/?course=han-ngu-1$(R)\n"
	@printf "  Bài đọc        $(G)http://localhost:$(PORT)/bai-doc/$(R)\n"
	@printf "  Đề thi         $(G)http://localhost:$(PORT)/de-thi/$(R)\n"
	@printf "  Kết quả học    $(G)http://localhost:$(PORT)/ket-qua/$(R)\n"
	@printf "  Bạn học        $(G)http://localhost:$(PORT)/ban-hoc/$(R)\n"
	@printf "  Tài khoản      $(G)http://localhost:$(PORT)/tai-khoan/$(R)\n"
	@printf "\n$(B)Trang quản trị$(R)  (chỉ tài khoản admin)\n"
	@printf "  Quản trị       $(G)http://localhost:$(PORT)/quan-tri/$(R)\n"
	@printf "  Kiểm tra máy chủ $(G)http://localhost:$(PORT)/healthz$(R)\n"
	@printf "\n$(B)Tài khoản dùng thử$(R) $(D)(chỉ trên database dev)$(R)\n"
	@printf "  Admin          $(C)$(ADMIN_USER)$(R) / $(C)$(ADMIN_PASS)$(R)\n"
	@printf "  Học viên       $(C)$(DEMO_USER)$(R) / $(C)$(DEMO_PASS)$(R)\n\n"

install: ## Cài thư viện
	npm install

db: ## Bật PostgreSQL dev trong Docker
	@docker info >/dev/null 2>&1 || { echo "Docker chưa chạy. Hãy mở Docker Desktop rồi chạy lại."; exit 1; }
	@DB_PORT=$(DB_PORT) docker compose up -d --wait db

db-stop: ## Tắt PostgreSQL dev (giữ dữ liệu)
	docker compose stop db

build: ## Build shared, API và giao diện
	npm run build

migrate: db ## Tạo/cập nhật bảng trong database dev
	cd apps/api && DATABASE_URL=$(DEV_DB_URL) npx prisma migrate deploy

seed: migrate ## Tạo tài khoản học viên dùng thử
	cd apps/api && NODE_ENV=development DATABASE_URL=$(DEV_DB_URL) DEMO_USERNAME=$(DEMO_USER) DEMO_PASSWORD=$(DEMO_PASS) node scripts/seed-demo.mjs

dev: db build seed ## Chạy toàn bộ ở http://localhost:3100 (Ctrl+C để dừng)
	@$(MAKE) --no-print-directory urls
	cd apps/api && $(DEV_ENV) node dist/main.js

web-dev: db build seed ## Sửa giao diện có tải lại ngay: API ở :3100, giao diện ở :3101
	@printf "\nGiao diện (tải lại khi sửa): $(G)http://localhost:$(WEB_DEV_PORT)/$(R)\n\n"
	@trap 'kill 0' EXIT; \
	(cd apps/api && $(DEV_ENV) TRUSTED_ORIGINS=http://localhost:$(WEB_DEV_PORT) node --watch dist/main.js) & \
	(cd apps/api && npx tsc -p tsconfig.json --watch --preserveWatchOutput) & \
	(cd apps/web && npx next dev --port $(WEB_DEV_PORT)) & \
	wait

test: ## Chạy kiểm thử (cần Docker để tạo database thử)
	@$(MAKE) --no-print-directory db
	npm run build -w @swj/shared
	npm test -w @swj/shared
	TEST_DATABASE_URL=$(DEV_DB_URL) npm test -w @swj/api

import-book: ## Thêm/cập nhật sách: make import-book FROM=sach.json SLUG=sach-moi TITLE="Sách mới" DESC="..." [LEVEL="HSK"] [POSITION=21]
	@test -n "$(FROM)" -a -n "$(SLUG)" -a -n "$(TITLE)" -a -n "$(DESC)" || { echo 'Cần FROM, SLUG, TITLE, DESC. Ví dụ: make import-book FROM=~/Downloads/sach.json SLUG=sach-moi TITLE="Sách mới" DESC="..."'; exit 1; }
	npm run build -w @swj/shared --silent
	cd apps/api && node scripts/import-book.mjs --from "$(FROM)" --slug "$(SLUG)" --title "$(TITLE)" --description "$(DESC)" \
		--level "$(or $(LEVEL),HSK)" $(if $(POSITION),--position $(POSITION)) $(if $(COVER),--cover "$(COVER)")
	@echo "Chạy lại make dev để nạp sách vào database."

import-hsk: ## Tạo lại 13 khóa tiếng Trung từ gói Study-with-Jerry: make import-hsk [HSK_SOURCE=...]
	npm run build -w @swj/shared --silent
	cd apps/api && node scripts/import-hsk.mjs --from "$(HSK_SOURCE)"

import-hsk56: ## Tạo lại 4 khóa HSK 5, HSK 6 từ gói Jerry_HSK_1-6: make import-hsk56 [HSK56_SOURCE=...]
	npm run build -w @swj/shared --silent
	cd apps/api && node scripts/import-hsk56.mjs --from "$(HSK56_SOURCE)"

import-media: ## Lấy đề thi, bài đọc, âm thanh từ gói Jerry_HSK_1-6 (chạy sau import-hsk, import-hsk56): make import-media [HSK56_SOURCE=...]
	npm run build -w @swj/shared --silent
	cd apps/api && node scripts/import-media.mjs --from "$(HSK56_SOURCE)"

docker-up: ## Chạy cả ứng dụng trong Docker ở http://localhost:8080
	@docker info >/dev/null 2>&1 || { echo "Docker chưa chạy. Hãy mở Docker Desktop rồi chạy lại."; exit 1; }
	DB_PORT=$(DB_PORT) APP_PORT=$(APP_PORT) docker compose --profile app up -d --build --wait
	@printf "\nỨng dụng: $(G)http://localhost:$(APP_PORT)/$(R)   admin / admin-docker-2026 $(D)(đổi bằng ADMIN_PASSWORD=...)$(R)\n\n"

docker-down: ## Tắt ứng dụng và database trong Docker (giữ dữ liệu)
	docker compose --profile app down

docker-logs: ## Xem log của ứng dụng trong Docker
	docker compose --profile app logs -f app

format: ## Format toàn bộ code (Prettier, thụt lề 4 dấu cách)
	npx prettier --write .

format-check: ## Kiểm tra code đã đúng chuẩn format chưa
	npx prettier --check .

typecheck: ## Kiểm tra kiểu TypeScript
	npm run typecheck -w @swj/api
	npm run typecheck -w @swj/web

clean-db: ## Xóa sạch database dev (mất dữ liệu dev)
	docker compose --profile app down -v
