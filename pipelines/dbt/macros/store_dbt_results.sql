{#
  Exécuté en on-run-end : historise le résultat de chaque modèle / test / seed
  dans ops.dbt_results (14 jours glissants), lu par la page /sante du site.
#}
{% macro store_dbt_results(results) %}
{% if execute %}
    {% set rows = [] %}
    {% for r in results if r.node.resource_type in ('model', 'test', 'seed') %}
        {% set node = r.node %}
        {% if node.resource_type == 'test' %}
            {% set target_model = (node.attached_node or '').split('.') | last %}
        {% else %}
            {% set target_model = node.name %}
        {% endif %}
        {% set message = ((r.message or '') | string)[:500] | replace("'", "''") %}
        {% set failures = r.failures if r.failures is not none else 'null' %}
        {% do rows.append(
            "('" ~ invocation_id ~ "', '" ~ node.resource_type ~ "', '" ~ node.name ~ "', '"
            ~ target_model ~ "', '" ~ r.status ~ "', " ~ failures ~ ", "
            ~ (r.execution_time or 0) | round(3) ~ ", '" ~ message ~ "')"
        ) %}
    {% endfor %}

    create table if not exists ops.dbt_results (
        invocation_id    text,
        run_at           timestamptz default now(),
        resource_type    text,
        name             text,
        model_name       text,
        status           text,
        failures         integer,
        execution_time_s numeric,
        message          text
    );
    delete from ops.dbt_results where run_at < now() - interval '14 days';
    {% if rows %}
    insert into ops.dbt_results
        (invocation_id, resource_type, name, model_name, status, failures, execution_time_s, message)
    values {{ rows | join(',\n') }};
    {% endif %}
{% endif %}
{% endmacro %}
