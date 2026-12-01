import os
import urllib.parse
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "mysql+pymysql://root:@localhost:3306/uniform_erp")


def ensure_mysql_database_exists(db_url: str):
    """If database is MySQL, ensure database exists before connecting."""
    if not db_url.startswith("mysql"):
        return
    try:
        import pymysql
        parsed = urllib.parse.urlparse(db_url)
        db_name = parsed.path.lstrip("/")
        if not db_name:
            return

        user = parsed.username or "root"
        password = urllib.parse.unquote(parsed.password or "")
        host = parsed.hostname or "localhost"
        port = parsed.port or 3306

        conn = pymysql.connect(
            host=host,
            user=user,
            password=password,
            port=port,
            charset="utf8mb4",
            connect_timeout=2,
        )
        with conn.cursor() as cursor:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        conn.close()
    except Exception:
        pass


BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQLITE_DB_PATH = os.path.join(BACKEND_DIR, "uniform_erp.db").replace("\\", "/")
DEFAULT_SQLITE_URL = f"sqlite:///{SQLITE_DB_PATH}"

def create_working_engine():
    db_url = os.getenv("DATABASE_URL", "mysql+pymysql://root:@localhost:3306/uniform_erp")
    if db_url == "sqlite:///./uniform_erp.db":
        db_url = DEFAULT_SQLITE_URL
    if db_url.startswith("mysql"):
        try:
            ensure_mysql_database_exists(db_url)
            eng = create_engine(
                db_url,
                pool_pre_ping=True,
                pool_recycle=3600,
                connect_args={"connect_timeout": 2}
            )
            with eng.connect() as conn:
                pass
            print(f"✓ Connected to MySQL database successfully!")
            return eng, db_url
        except Exception as e:
            print(f"\n⚠️ [Database Notice] MySQL server on localhost is unreachable: {e}")
            print(f"ℹ️ Auto-falling back to SQLite ({SQLITE_DB_PATH}) so you can test seamlessly!\n")
            return create_engine(DEFAULT_SQLITE_URL, connect_args={"check_same_thread": False}), DEFAULT_SQLITE_URL
    else:
        return create_engine(db_url, connect_args={"check_same_thread": False}), db_url


engine, DATABASE_URL = create_working_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
