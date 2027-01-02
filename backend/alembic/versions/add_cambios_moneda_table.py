"""add cambios_moneda table for money exchanged between two currencies

Revision ID: add_cambios_moneda
Revises: None
Create Date: 2027-01-02

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = 'add_cambios_moneda'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    """New table only: existing movements and balances are left untouched."""
    op.create_table(
        'cambios_moneda',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text('gen_random_uuid()')),
        sa.Column('usuario_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('fecha', sa.Date(), nullable=False),
        sa.Column('moneda_origen', sa.String(length=10), nullable=False),
        sa.Column('monto_origen', sa.Numeric(15, 2), nullable=False),
        sa.Column('moneda_destino', sa.String(length=10), nullable=False),
        sa.Column('monto_destino', sa.Numeric(15, 2), nullable=False),
        sa.Column('notas', sa.Text(), nullable=True),
        sa.Column('creado_en', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('NOW()')),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.CheckConstraint('monto_origen > 0 AND monto_destino > 0', name='check_cambio_montos_positive'),
        sa.CheckConstraint('moneda_origen <> moneda_destino', name='check_cambio_monedas_distintas'),
    )
    op.create_index('idx_cambios_moneda_usuario_fecha', 'cambios_moneda', ['usuario_id', 'fecha'])


def downgrade():
    op.drop_index('idx_cambios_moneda_usuario_fecha', table_name='cambios_moneda')
    op.drop_table('cambios_moneda')
