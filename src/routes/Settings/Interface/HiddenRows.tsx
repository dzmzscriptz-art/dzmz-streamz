import React from 'react';
import { showRow, useHiddenRows } from 'stremio/common/hiddenRows';
import { Group, Row, RowButton } from '../components';

// Rows hidden from the Board with their "Hide" button, and a way to bring them back.
const HiddenRows = () => {
    const hidden = useHiddenRows();
    return (
        <Group
            rowId={'hiddenRows'}
            title={'Hidden Board rows'}
            description={hidden.length === 0 ?
                'Hover any row on the Board and click "Hide" to take it off your home page. Hidden rows show up here.'
                :
                'These rows are hidden from the Board. The add-ons are still installed and still work everywhere else.'}
        >
            {hidden.map((row) => (
                <Row key={row.key} rowId={`hidden-${row.key}`} label={row.label}>
                    <RowButton label={'Show again'} onClick={() => showRow(row.key)} />
                </Row>
            ))}
        </Group>
    );
};

export default HiddenRows;
