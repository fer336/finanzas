"""add cierres_mensuales table (monthly close snapshots)

Revision ID: add_cierres_mensuales
Revises: add_segunda_fecha_pp
Create Date: 2026-12-18

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = 'add_cierres_mensuales'
down_revision = 'add_segunda_fecha_pp'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'cierres_mensuales',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('usuario_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('usuarios.id', ondelete='CASCADE'), nullable=False),
        sa.Column('mes', sa.String(7), nullable=False),
        sa.Column('moneda', sa.String(10), nullable=False),
        sa.Column('saldo_inicial', sa.Numeric(15, 2), nullable=False),
        sa.Column('total_ingresos', sa.Numeric(15, 2), nullable=False),
        sa.Column('total_gastos', sa.Numeric(15, 2), nullable=False),
        sa.Column('saldo_final', sa.Numeric(15, 2), nullable=False),
        sa.Column('detalle', postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column('cerrado_en', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('usuario_id', 'mes', 'moneda', name='uq_cierre_usuario_mes_moneda'),
    )
    op.create_index('ix_cierres_mensuales_usuario_id', 'cierres_mensuales', ['usuario_id'])
    op.create_index('idx_cierres_usuario_mes', 'cierres_mensuales', ['usuario_id', 'mes'])


def downgrade():
    op.drop_index('idx_cierres_usuario_mes', table_name='cierres_mensuales')
    op.drop_index('ix_cierres_mensuales_usuario_id', table_name='cierres_mensuales')
    op.drop_table('cierres_mensuales')
