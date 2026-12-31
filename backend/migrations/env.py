import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

# Migrations must inspect metadata without running the application's normal
# create_all startup side effect.
os.environ["EKJAM_SKIP_CREATE_ALL"] = "1"
import main  # noqa: E402

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

if os.getenv("DATABASE_URL"):
    database_url = os.environ["DATABASE_URL"].replace("postgresql://", "postgresql+psycopg://")
    config.set_main_option("sqlalchemy.url", database_url)

target_metadata = main.Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
